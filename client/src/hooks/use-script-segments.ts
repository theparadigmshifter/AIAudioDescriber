import { useState, useCallback, useMemo } from 'react';
import { sortSegmentsByTime } from '@shared/utils';
import { AD_TIMING } from "@shared/constants";

export interface ScriptSegment {
  id: number;
  startTime: number;
  endTime: number;
  text: string;
  speaker?: string;
  emotion?: string;
  type: 'dialogue' | 'ad' | 'ocr';
  thumbnail?: string;
  confidence?: number;
  isEditing?: boolean;
}

export function useScriptSegments(initialSegments: ScriptSegment[] = []) {
  const [segments, setSegments] = useState<ScriptSegment[]>(initialSegments);
  const [editingSegmentId, setEditingSegmentId] = useState<number | null>(null);

  // Sorted segments by time
  const sortedSegments = useMemo(() => 
    sortSegmentsByTime(segments), 
    [segments]
  );

  // Active segment based on current time
  const getActiveSegment = useCallback((currentTime: number): ScriptSegment | null => {
    return sortedSegments.find(segment => 
      currentTime >= segment.startTime && currentTime <= segment.endTime
    ) || null;
  }, [sortedSegments]);

  // Update segment text
  const updateSegmentText = useCallback((id: number, text: string) => {
    setSegments(prev => prev.map(segment =>
      segment.id === id ? { ...segment, text } : segment
    ));
  }, []);

  // Update segment properties
  const updateSegment = useCallback((id: number, updates: Partial<ScriptSegment>) => {
    setSegments(prev => prev.map(segment =>
      segment.id === id ? { ...segment, ...updates } : segment
    ));
  }, []);

  // Add new segment
  const addSegment = useCallback((newSegment: Omit<ScriptSegment, 'id'>) => {
    const id = Math.max(0, ...segments.map(s => s.id)) + 1;
    setSegments(prev => [...prev, { ...newSegment, id }]);
  }, [segments]);

  // Remove segment
  const removeSegment = useCallback((id: number) => {
    setSegments(prev => prev.filter(segment => segment.id !== id));
  }, []);

  // Toggle editing state
  const toggleEditing = useCallback((id: number) => {
    setEditingSegmentId(prev => prev === id ? null : id);
  }, []);

  // Cancel editing
  const cancelEditing = useCallback(() => {
    setEditingSegmentId(null);
  }, []);

  // Get segments by type
  const getSegmentsByType = useCallback((type: ScriptSegment['type']) => {
    return sortedSegments.filter(segment => segment.type === type);
  }, [sortedSegments]);

  // Get gaps between dialogue segments (for AD insertion)
  const getDialogueGaps = useCallback((minGapDuration: number = AD_TIMING.MIN_GAP_SECONDS) => {
    const dialogueSegments = getSegmentsByType('dialogue');
    const gaps: { start: number; end: number; duration: number }[] = [];
    
    for (let i = 0; i < dialogueSegments.length - 1; i++) {
      const current = dialogueSegments[i];
      const next = dialogueSegments[i + 1];
      const gapStart = current.endTime;
      const gapEnd = next.startTime;
      const duration = gapEnd - gapStart;
      
      if (duration >= minGapDuration) {
        gaps.push({ start: gapStart, end: gapEnd, duration });
      }
    }
    
    return gaps;
  }, [getSegmentsByType]);

  return {
    segments: sortedSegments,
    editingSegmentId,
    getActiveSegment,
    updateSegmentText,
    updateSegment,
    addSegment,
    removeSegment,
    toggleEditing,
    cancelEditing,
    getSegmentsByType,
    getDialogueGaps,
    setSegments,
  };
}