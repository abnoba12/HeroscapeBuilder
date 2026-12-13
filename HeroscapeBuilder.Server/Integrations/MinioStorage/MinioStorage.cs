using HeroscapeBuilder.Server.Integrations.Interfaces;
using Minio.DataModel.Args;
using Minio;
using Microsoft.AspNetCore.StaticFiles;
using System.Reactive.Linq;
using System.Text.RegularExpressions;

namespace HeroscapeBuilder.Server.Integrations.MinioStorage
{
    public class MinioStorage : IFileStorage<byte[]>
    {
        private readonly IMinioClient _minioClient;

        public MinioStorage(string endpoint, string accessKey, string secretKey)
        {
            _minioClient = new MinioClient()
                .WithEndpoint(endpoint)
                .WithCredentials(accessKey, secretKey)
                .Build()
                .WithSSL(true);
        }

        public async Task<string> UploadAsync(byte[] fileData, string path)
        {
            var bucketName = GetBucketName(path);
            path = path.Replace($"/{bucketName}/", "");

            var putArgs = new PutObjectArgs()
                .WithBucket(bucketName)
                .WithObject(path)
                .WithContentType(GetContentType(path));

            var cacheControl = GetCacheControl(bucketName, path);
            if (cacheControl != null)
            {
                putArgs.WithHeaders(new Dictionary<string, string> { ["Cache-Control"] = cacheControl });
            }

            using var stream = new MemoryStream(fileData);
            await _minioClient.PutObjectAsync(putArgs
                .WithStreamData(stream)
                .WithObjectSize(stream.Length));

            // Constructing the URL manually as Endpoint is not directly accessible
            return $"/{bucketName}{path}";
        }

        public async Task<byte[]> DownloadAsync(string path)
        {
            var bucketName = GetBucketName(path);
            path = path.Replace($"/{bucketName}/", "");

            using var memoryStream = new MemoryStream();
            await _minioClient.GetObjectAsync(new GetObjectArgs()
                .WithBucket(bucketName)
                .WithObject(path)
                .WithCallbackStream(stream => stream.CopyTo(memoryStream)));
            return memoryStream.ToArray();
        }

        public async Task<string> UpdateAsync(byte[] fileData, string path)
        {
            return await UploadAsync(fileData, path);
        }

        public async Task<bool> DeleteAsync(string oPath)
        {
            // Extract the bucket name
            var bucketName = GetBucketName(oPath);

            // Remove the bucket name from the path
            var path = oPath.Replace($"/{bucketName}/", "");

            if (await FileExistsAsync(oPath))
            {
                // Ensure the path is not empty
                if (string.IsNullOrWhiteSpace(path))
                    throw new ArgumentException("Invalid path: Path must specify an object to delete.", nameof(path));

                // Delete the object from the bucket
                await _minioClient.RemoveObjectAsync(new RemoveObjectArgs()
                    .WithBucket(bucketName)
                    .WithObject(path));
                return true;
            }
            return false;
        }


        public async Task<bool> FileExistsAsync(string path)
        {
            var bucketName = GetBucketName(path);
            path = path.Replace($"/{bucketName}/", "");

            try
            {
                var file = await _minioClient.StatObjectAsync(new StatObjectArgs()
                    .WithBucket(bucketName)
                    .WithObject(path));
                return file.Size > 0;
            }
            catch (Minio.Exceptions.ObjectNotFoundException)
            {
                return false;
            }
        }

        public async Task<IEnumerable<IFile>> ListFilesAsync(string path)
        {
            var bucketName = GetBucketName(path);
            path = path.Replace($"/{bucketName}/", "");

            var files = new List<IFile>();
            var completionSource = new TaskCompletionSource<bool>();

            var listObjectsArgs = new ListObjectsArgs()
                .WithBucket(bucketName)
                .WithPrefix(path)
                .WithRecursive(false);

            var observable = _minioClient.ListObjectsAsync(listObjectsArgs);

            observable.Subscribe(
                item =>
                {
                    files.Add(new MinioFile
                    {
                        Name = item.Key,
                        MetaData = new Dictionary<string, object> { { "Size", item.Size } },
                        UpdatedAt = item.LastModifiedDateTime
                    });
                },
                ex =>
                {
                    completionSource.TrySetException(ex); // Signal completion with an error
                },
                () =>
                {
                    completionSource.TrySetResult(true); // Signal successful completion
                }
            );

            await completionSource.Task; // Wait until the subscription is complete
            return files;
        }

        public async Task<CacheHeaderResult> ApplyImageCacheHeadersAsync(string bucketName)
        {
            var listArgs = new ListObjectsArgs().WithBucket(bucketName).WithRecursive(true);
            var result = new CacheHeaderResult();

            foreach (var item in await _minioClient.ListObjectsAsync(listArgs).ToList())
            {
                var path = $"/{bucketName}/{item.Key}";
                var wanted = GetCacheControl(bucketName, item.Key);
                if (item.IsDir || wanted == null) continue;

                try
                {
                    var stat = await _minioClient.StatObjectAsync(new StatObjectArgs().WithBucket(bucketName).WithObject(item.Key));
                    if (stat.MetaData.TryGetValue("Cache-Control", out var current) && current == wanted)
                    {
                        result.AlreadyCorrect++;
                        continue;
                    }

                    // Writing the same bytes back under the same name is how the header gets added to a stored object.
                    var data = await DownloadAsync(path);
                    if (data.LongLength != stat.Size) throw new IOException("Downloaded size does not match the stored file.");
                    await UploadAsync(data, path);
                    result.Updated++;
                }
                catch (Exception ex)
                {
                    result.Failed.Add($"{path}: {ex.Message}");
                }
            }

            return result;
        }

        public string PathCombine(IEnumerable<string> pathParts)
        {

            return string.Join("/", pathParts.Select(p => p.Replace("\\", "/").Trim('/')));
        }

        private const string ThumbnailBucket = "thumbs";

        /// <summary>
        /// Images whose name carries a random or content hash never change under the same URL, so they are cached for
        /// good. Any other image can be overwritten in place, so it is cached for a day. Other files get no header.
        /// </summary>
        private static string? GetCacheControl(string bucketName, string path)
        {
            if (!GetContentType(path).StartsWith("image/")) return null;

            return bucketName == ThumbnailBucket || HashedName.IsMatch(path)
                ? "public, max-age=31536000, immutable"
                : "public, max-age=86400";
        }

        private static readonly Regex HashedName = new(@"-[0-9a-f]{8}\.[A-Za-z]+$");

        private static string GetContentType(string path)
        {
            return ContentTypes.TryGetContentType(path, out var contentType) ? contentType : "application/octet-stream";
        }

        private static readonly FileExtensionContentTypeProvider ContentTypes = new();

        private string GetBucketName(string path)
        {
            var parts = path.Split('/').Where(x => !string.IsNullOrEmpty(x)).ToList();
            if (parts.Count > 0)
            {
                return parts.First();
            }
            else
            {
                throw new ArgumentException("Unable to determine file path");
            }
        }
    }
}
