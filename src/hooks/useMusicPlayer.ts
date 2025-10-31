// useMusicPlayer hook - Integrates react-native-track-player with Zustand
import { useCallback, useEffect, useState } from 'react';
import TrackPlayer, {
  State,
  usePlaybackState,
  useProgress,
  Event,
  useTrackPlayerEvents,
  Capability,
} from 'react-native-track-player';
import { useMusicStore, selectCurrentTrack, selectIsPlaying } from '../stores/musicStore';
import { useUserStore } from '../stores/userStore';
import type { MusicChallenge, UseMusicPlayerReturn } from '../types';


export const useMusicPlayer = (): UseMusicPlayerReturn => {

  // TrackPlayer hooks
  const playbackState = usePlaybackState();
  const progress = useProgress();
  
  // Local state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Zustand store selectors
  const currentTrack = useMusicStore(selectCurrentTrack);
  const isPlaying = useMusicStore(selectIsPlaying);
  const setCurrentTrack = useMusicStore((state) => state.setCurrentTrack);
  const setIsPlaying = useMusicStore((state) => state.setIsPlaying);
  const setCurrentPosition = useMusicStore((state) => state.setCurrentPosition);
  const updateProgress = useMusicStore((state) => state.updateProgress);
  const markChallengeComplete = useMusicStore((state) => state.markChallengeComplete);
  const setPointsAwarded = useMusicStore((state) => state.setPointsAwarded);
  const addPoints = useUserStore((state) => state.addPoints);
  const completeChallenge = useUserStore((state) => state.completeChallenge);

  useEffect(() => {
    let isMounted = true;

    const initPlayer = async () => {
      try {
        // Check if TrackPlayer is already initialized
        let alreadySetup = false;
        try {
          await TrackPlayer.getActiveTrackIndex();
          alreadySetup = true;
        } catch {
          alreadySetup = false;
        }

        if (alreadySetup) {
          console.log('TrackPlayer already initialized, skipping setup');
          return; // Exit early if already set up
        }

        console.log('Setting up TrackPlayer...');
        await TrackPlayer.setupPlayer();

        // Set capabilities for play/pause/seek
        await TrackPlayer.updateOptions({
          capabilities: [
            Capability.Play,
            Capability.Pause,
            Capability.SeekTo,
          ],
          compactCapabilities: [Capability.Play, Capability.Pause],
        });

        console.log('TrackPlayer initialized successfully');
      } catch (err: any) {
        // Only log real errors; ignore harmless "already initialized" or "not initialized"
        if (
          err?.code !== 'player_already_initialized' &&
          err?.code !== 'player_not_initialized'
        ) {
          console.error('Failed to setup TrackPlayer', err);
          if (isMounted) setError('Failed to initialize audio player');
        }
      }
    };

    initPlayer();

    // Cleanup to prevent state update after unmount
    return () => {
      isMounted = false;
    };
  }, []);
      
  // Track playback state changes
  useEffect(() => {
    // Some versions of usePlaybackState may return an object, so extract value if needed
    let stateValue: any = playbackState;
    if (typeof playbackState === 'object' && playbackState !== null && 'state' in playbackState) {
      stateValue = playbackState.state;
    }
    const isCurrentlyPlaying = stateValue === State.Playing;
    // if (isCurrentlyPlaying !== isPlaying) {
    //   setIsPlaying(isCurrentlyPlaying);
    // }
    setIsPlaying(isCurrentlyPlaying);
  }, [playbackState, isPlaying, setIsPlaying]);


  useEffect(() => {
    if (!currentTrack || progress.position <= 0) return;

    setCurrentPosition(progress.position);

    const progressPercentage = (progress.position / progress.duration) * 100;
    updateProgress(currentTrack.id, progressPercentage);

    // Only award points once using the new store flag
    if (progressPercentage >= 90 && !currentTrack.pointsAwarded) {
      // Mark challenge complete
      console.log(currentTrack.pointsAwarded)
      markChallengeComplete(currentTrack.id);
      completeChallenge(currentTrack.id);

      // Add points only once
      addPoints(currentTrack.points);

      // Set points awarded flag in store
      setPointsAwarded(currentTrack.id, true);
    }
  }, [
    progress.position,
    progress.duration,
    currentTrack,
    setCurrentPosition,
    updateProgress,
    markChallengeComplete,
    completeChallenge,
    addPoints,
    setPointsAwarded,
  ]);
  
  // Handle track player events
  useTrackPlayerEvents([Event.PlaybackError], (event) => {
    if (event.type === Event.PlaybackError) {
      setError(`Playback error: ${event.message}`);
      setLoading(false);
    }
  });

  const play = useCallback(async (track: MusicChallenge) => {
    try {
      setLoading(true);
      setError(null);
      
      // Reset and add new track
      await TrackPlayer.reset();
      await TrackPlayer.add({
        id: track.id,
        url: track.audioUrl,
        title: track.title,
        artist: track.artist,
        duration: track.duration,
      });

      // Set player capabilities (updated from deprecated stopWithApp)
      await TrackPlayer.updateOptions({
        capabilities: [
          Capability.Play,
          Capability.Pause,
          Capability.SeekTo,
          Capability.Stop,
        ],
        compactCapabilities: [Capability.Play, Capability.Pause],
      });
      
      // Start playback
      await TrackPlayer.play();
      setCurrentTrack(track);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Playback failed';
      setError(errorMessage);
      console.error('TrackPlayer error:', err);
    } finally {
      setLoading(false);
    }
  }, [setCurrentTrack]);

  const pause = useCallback(async () => {
    try {
      await TrackPlayer.pause();
    } catch (err) {
      console.error('Pause error:', err);
    }
  }, []);

  const seekTo = useCallback(async (seconds: number) => {
    try {
      await TrackPlayer.seekTo(seconds);
    } catch (err) {
      console.error('Seek error:', err);
    }
  }, []);

  const resume = useCallback(async () => {
    try {
      await TrackPlayer.play();
    } catch (err) {
      console.error('Resume error:', err);
    }
  }, []);

  // Extract value for isPlaying return as well
  let stateValue: any = playbackState;
  if (typeof playbackState === 'object' && playbackState !== null && 'state' in playbackState) {
    stateValue = playbackState.state;
  }
  return {
    isPlaying: stateValue === State.Playing,
    currentTrack,
    currentPosition: progress.position,
    duration: progress.duration,
    play,
    pause,
    seekTo,
    resume,
    loading,
    error,
  };
};