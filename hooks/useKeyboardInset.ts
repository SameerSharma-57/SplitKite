import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform, type KeyboardEvent } from 'react-native';

export interface KeyboardInsetState {
  isKeyboardVisible: boolean;
  keyboardHeight: number;
  keyboardTopY: number;
}

const CLOSED_STATE: KeyboardInsetState = {
  isKeyboardVisible: false,
  keyboardHeight: 0,
  keyboardTopY: Number.POSITIVE_INFINITY,
};

/**
 * Tracks the active soft keyboard dimensions on Android & iOS.
 */
export function useKeyboardInset(): KeyboardInsetState {
  const [state, setState] = useState<KeyboardInsetState>(CLOSED_STATE);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const handleShow = (e: KeyboardEvent) => {
      const winH = Dimensions.get('window').height;
      const reportedHeight = e.endCoordinates?.height ?? 0;
      const reportedTopY = e.endCoordinates?.screenY;
      // On Android edge-to-edge, prefer positive height; fall back to screenY delta if needed.
      const height =
        reportedHeight > 0
          ? reportedHeight
          : typeof reportedTopY === 'number' && reportedTopY > 0
            ? Math.max(0, winH - reportedTopY)
            : 0;
      const topY =
        typeof reportedTopY === 'number' && reportedTopY > 0
          ? reportedTopY
          : winH - height;

      setState({
        isKeyboardVisible: height > 0,
        keyboardHeight: height,
        keyboardTopY: topY,
      });
    };

    const handleHide = () => {
      setState(CLOSED_STATE);
    };

    const showSub = Keyboard.addListener(showEvent, handleShow);
    const hideSub = Keyboard.addListener(hideEvent, handleHide);
    const changeSub =
      Platform.OS === 'ios' ? Keyboard.addListener('keyboardWillChangeFrame', handleShow) : null;

    return () => {
      showSub.remove();
      hideSub.remove();
      changeSub?.remove();
    };
  }, []);

  return state;
}
