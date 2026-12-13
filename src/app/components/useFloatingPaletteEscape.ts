import { useDismissibleSurface } from '../../shared/ui/useDismissibleSurface';

export function useFloatingPaletteEscape(isOpen: boolean, onClose: () => void) {
  useDismissibleSurface({ enabled: isOpen, onDismiss: onClose });
}
