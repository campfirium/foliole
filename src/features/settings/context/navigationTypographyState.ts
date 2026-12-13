import { useLayoutEffect, useState } from 'react';

import { DEFAULT_NAVIGATION_TITLE_FONT_SIZE, applyNavigationFontSize, getNavigationTitleFontSize, setNavigationTitleFontSize } from '../../nodes/components/navigationTypographySettings';
import { getNodeListRowSpacing, setNodeListRowSpacing, DEFAULT_NODE_LIST_ROW_SPACING } from '../../nodes/components/nodeListRowSpacingSettings';

export function useNavigationTypographyState() {
  const [nodeListRowSpacingState, setNodeListRowSpacingState] = useState(getNodeListRowSpacing);
  const [topicListFontSizeState, setTopicListFontSizeState] = useState(getNavigationTitleFontSize);
  useLayoutEffect(applyNavigationFontSize, []);
  const setTopicListFontSize = (value: number) => (setNavigationTitleFontSize(value), setTopicListFontSizeState(getNavigationTitleFontSize()));

  return {
    nodeListRowSpacingState,
    resetNodeListRowSpacing: () => (setNodeListRowSpacing(DEFAULT_NODE_LIST_ROW_SPACING), setNodeListRowSpacingState(DEFAULT_NODE_LIST_ROW_SPACING)),
    setNodeListRowSpacing: (value: number) => (setNodeListRowSpacing(value), setNodeListRowSpacingState(getNodeListRowSpacing())),
    topicListFontSizeState,
    resetTopicListFontSize: () => setTopicListFontSize(DEFAULT_NAVIGATION_TITLE_FONT_SIZE),
    setTopicListFontSize
  };
}
