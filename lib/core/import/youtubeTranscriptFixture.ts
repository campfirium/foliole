/** What YouTube answers, cut down to what is read: the player's details, and the transcript under its chapters. */
export function youtubePlayerAnswer(captions: object | null, details: object = {}) {
  return {
    ...(captions ? { captions: { playerCaptionsTracklistRenderer: captions } } : {}),
    playabilityStatus: { status: 'OK' },
    videoDetails: { author: 'A Channel', shortDescription: 'First line\nsecond line\n\nMore <here>', title: 'A Talk & Its Title', ...details }
  };
}

function captionRow([startTimeSeconds, simpleText]: [number, string]) {
  return { macroMarkersPanelItemViewModel: {
    item: { timelineItemViewModel: { contentItems: [{ transcriptSegmentViewModel: { simpleText } }] } },
    onTap: { innertubeCommand: { watchEndpoint: startTimeSeconds ? { startTimeSeconds } : {} } }
  } };
}

export function youtubePanelAnswer(sections: { lines: [number, string][]; title?: string }[]) {
  const contents = sections.map(({ lines, title }) => ({ itemSectionRenderer: {
    contents: lines.map(captionRow),
    ...(title ? { header: { macroMarkersPanelItemViewModel: { item: { timelineChapterViewModel: { title } } } } } : {})
  } }));
  return { content: { engagementPanelSectionListRenderer: { content: { sectionListRenderer: { contents } } } } };
}
