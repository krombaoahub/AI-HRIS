import { MAX_POSITION_ACCURACY_METERS, type Coordinates } from '@app/shared';
import { useEffect, useRef, useState } from 'react';
import { UNEXPECTED_MESSAGE } from '@/api/http';
import { currentPosition, GeolocationError } from '@/lib/geolocation';

interface State {
  locating: boolean;
  status: string;
  error: string | null;
}

const IDLE: State = { locating: false, status: '', error: null };

const round = (degrees: number) => Math.round(degrees * 1e6) / 1e6;

/** Finds where this device is, to use as the centre of a work location. */
export function useLocateCentre(onFound: (centre: Coordinates) => void) {
  const [state, setState] = useState<State>(IDLE);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function find() {
    setState({ ...IDLE, locating: true, status: 'Finding your location...' });
    try {
      const { latitude, longitude, accuracyMeters } = await currentPosition();
      // A closed dialog drops the result.
      if (!mounted.current) return;
      const accuracy = Math.ceil(accuracyMeters);
      // A wrong centre would lock people out, so a vague position fills in nothing.
      if (accuracyMeters > MAX_POSITION_ACCURACY_METERS) {
        setState({
          ...IDLE,
          error: `Your location is accurate only to about ${accuracy} m. Try again on a phone or near a window, or enter the coordinates yourself.`,
        });
        return;
      }
      onFound({ latitude: round(latitude), longitude: round(longitude) });
      setState({ ...IDLE, status: `Coordinates filled in, accurate to about ${accuracy} m.` });
    } catch (reason) {
      if (!mounted.current) return;
      const error = reason instanceof GeolocationError ? reason.message : UNEXPECTED_MESSAGE;
      setState({ ...IDLE, error });
    }
  }

  return { ...state, locate: () => void find(), reset: () => setState(IDLE) };
}
