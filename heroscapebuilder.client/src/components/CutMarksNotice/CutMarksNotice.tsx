import React from 'react';

interface CutMarksNoticeProps {
    className?: string;
}

const CutMarksNotice: React.FC<CutMarksNoticeProps> = ({ className = '' }) => (
    <div className={`alert alert-info ${className}`.trim()} role="note">
        <strong>Cut along the marks.</strong> Most of our cards are printed oversized, with crop (cut) marks in the
        margin. This is standard in the print industry and leaves a little extra image around the card edge
        (called bleed). After printing, cut along the marks to trim each card to its proper size. If you skip this
        step the card will be too large and the outline and marks will still show on it.
    </div>
);

export default CutMarksNotice;
