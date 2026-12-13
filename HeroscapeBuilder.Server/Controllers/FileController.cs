using HeroscapeBuilder.Server.Common.Jobs;
using HeroscapeBuilder.Server.Domain.Entities;
using HeroscapeBuilder.Server.Integrations.Interfaces;
using HeroscapeBuilder.Server.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Diagnostics.Eventing.Reader;
using System.Linq;

namespace HeroscapeBuilder.Server.Controllers
{
    [Route("api/[controller]/[action]")]
    [ApiController]
    public class FileController : ControllerBase
    {
        private readonly FileService _fileService;
        private readonly ImageService _imageOptimizationService;
        private readonly ThumbnailRebuildJob _thumbnailRebuildJob;

        public FileController(FileService fileService, ImageService imageOptimizationService, ThumbnailRebuildJob thumbnailRebuildJob)
        {
            _thumbnailRebuildJob = thumbnailRebuildJob;
            _fileService = fileService;
            _imageOptimizationService = imageOptimizationService;
        }

        [ResponseCache(Duration = 60, Location = ResponseCacheLocation.Any)]
        [HttpGet]
        public async Task<List<UnitFileEntity>> GetFilesByPurposeAsync(string purpose)
        {            
            return await _fileService.GetFilesByPurpose(purpose);
        }

        [RequestSizeLimit(200 * 1024 * 1024)] // 200 MB limit
        [Authorize(Roles = "Admin")]
        [HttpPut]
        public async Task<IActionResult> AddFileToUnit(int armyCardId, string filePurpose, string fileName, long? parentFileId)
        {
            try
            {
                // Check if there is any file in the request
                if (Request.Form.Files.Count == 0)
                {
                    return BadRequest("No file uploaded");
                }

                var file = Request.Form.Files[0];

                if (file == null || file.Length == 0)
                {
                    return BadRequest("Invalid file");
                }

                fileName = fileName.Replace(" ", "_");

                // Example: Read file content into a memory stream
                using (var stream = new MemoryStream())
                {
                    await file.CopyToAsync(stream);
                    var fileData = stream.ToArray();
                    var success = await _fileService.AddFileToUnit(armyCardId, filePurpose, fileName, fileData, parentFileId);
                    if (success)
                    {
                        return Ok("File added successfully");
                    }
                }

                return BadRequest("Unkown status");
                
            }catch (Exception ex)
            {
                return BadRequest(ex.ToString());
            }
        }

        [Authorize(Roles = "Admin")]
        [HttpPut]
        public async Task<IActionResult> OptmizeImages(string Folder, string Purpose = "PRINT", int? MaxWidth = null, int? MaxHeight = null)
        {
            var optImgs = await _imageOptimizationService.OptimizeImagesInStorageAsync(Folder, Purpose, MaxWidth, MaxHeight);

            if (optImgs != null && optImgs.Count > 0)
            {
                return Ok(optImgs);
            }

            return StatusCode(500, "Failed to optimize images.");
        }

        /// <summary>
        /// Adds cache headers to images stored before they were set on upload. Safe to run again: it skips finished files.
        /// </summary>
        [Authorize(Roles = "Admin")]
        [HttpPost]
        public async Task<IActionResult> ApplyImageCacheHeaders([FromServices] IFileStorage<byte[]> blobStorage)
        {
            var results = new Dictionary<string, CacheHeaderResult>();
            foreach (var bucket in new[] { "thumbs", "map", "card-assets", "card-blanks" })
            {
                try
                {
                    results[bucket] = await blobStorage.ApplyImageCacheHeadersAsync(bucket);
                }
                catch (Exception ex)
                {
                    results[bucket] = new CacheHeaderResult { Failed = { ex.Message } };
                }
            }

            return Ok(results);
        }

        /// <summary>Rebuilds every PDF thumbnail (all card types) in the background. Poll GetRebuildThumbnailsStatus for progress.</summary>
        [Authorize(Roles = "Admin")]
        [HttpPost]
        public IActionResult StartRebuildAllThumbnails()
        {
            if (!_thumbnailRebuildJob.TryStart())
            {
                return Conflict("A thumbnail rebuild is already running.");
            }

            return Accepted(_thumbnailRebuildJob.GetStatus());
        }

        [Authorize(Roles = "Admin")]
        [HttpGet]
        public IActionResult GetRebuildThumbnailsStatus()
        {
            return Ok(_thumbnailRebuildJob.GetStatus());
        }

        [Authorize(Roles = "Admin")]
        [HttpPut]
        public async Task<IActionResult> RegenerateThumbnailsAsync(int armyCardId, string armyCardType)
        {
            try
            {
                await _fileService.RegenerateThumbnailAsync(armyCardId, armyCardType);
                return Ok("Thumbnail regenerated successfully.");
            }
            catch (AggregateException aggEx)
            {
                var details = string.Join("; ", aggEx.InnerExceptions.Select(e => e.Message));
                return BadRequest($"Failed to regenerate thumbnails for one or more army cards: {details}");
            }
            catch (Exception ex)
            {
                return BadRequest(ex.Message);
            }
        }
    }
}
