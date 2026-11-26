import type { Page } from 'playwright-core';
import type { CaptionQualityResult } from './caption-quality.js';
export type { CaptionQualityResult } from './caption-quality.js';
export type { DrmCheckResult } from './drm-checker.js';
export type { LiveDetectionResult } from './live-detector.js';
export type { IframeCheckResult, IframeInfo, IframeIssue } from './iframe-checker.js';
export type { BitrateCheckResult } from './bitrate-checker.js';
export type { SDKKnownIssuesResult, KnownIssue } from './sdk-known-issues.js';
export type { SignLanguageResult, SignLanguageIndicator } from './sign-language-checker.js';

// --- Player Detection ---

export type PlayerSDK =
  | 'hls.js'
  | 'dash.js'
  | 'shaka'
  | 'videojs'
  | 'jwplayer'
  | 'bitmovin'
  | 'plyr'
  | 'eyevinn'
  | 'native'
  | 'unknown';

export interface DetectedPlayer {
  sdk: PlayerSDK;
  version: string | null;
  containerSelector: string;
  mediaElements: MediaElementInfo[];
}

export interface MediaElementInfo {
  tagName: 'video' | 'audio';
  selector: string;
  src: string | null;
  hasTracks: boolean;
  trackCount: number;
}

// --- Manifest Parsing ---

export interface ManifestInfo {
  url: string;
  type: 'hls' | 'dash';
  subtitleTracks: ManifestTrack[];
  audioTracks: ManifestAudioTrack[];
  /** Manifest body. Present only while the analysis runs; stripped from every stored or returned result. */
  rawContent?: string;
}

export interface ManifestTrack {
  language: string | null;
  name: string | null;
  uri: string | null;
  isDefault: boolean;
  autoSelect: boolean;
  forced: boolean;
}

export interface ManifestAudioTrack {
  language: string | null;
  name: string | null;
  uri: string | null;
  isDefault: boolean;
  autoSelect: boolean;
  isAudioDescription: boolean;
  characteristics: string | null;
}

// --- Caption Checking ---

export interface CaptionCheckResult {
  domTracks: DomTrackInfo[];
  manifestTracks: ManifestTrack[];
  playerApiTracks: PlayerApiTrackInfo[];
  hasCaptions: boolean;
  hasLanguageAttributes: boolean;
  quality?: CaptionQualityResult;
}

export interface DomTrackInfo {
  kind: string;
  src: string | null;
  srclang: string | null;
  label: string | null;
  parentSelector: string;
}

export interface PlayerApiTrackInfo {
  label: string | null;
  language: string | null;
  kind: string | null;
}

// --- Audio Description Checking ---

export interface AudioDescriptionCheckResult {
  domDescriptionTracks: DomTrackInfo[];
  manifestADTracks: ManifestAudioTrack[];
  hasAudioDescription: boolean;
  hasADSelector: boolean;
}

export interface AudioTrackAnalysis {
  totalTracks: number;
  languages: string[];
  hasAudioDescription: boolean;
  adLanguages: string[];
  hasMultipleLanguages: boolean;
  hasDefaultTrack: boolean;
  languagesMissingAD: string[];
}

// --- Player Accessibility ---

export interface ContrastResult {
  controlsChecked: number;
  controlsBelowMinimum: number;  // below 3:1
  controlsBelowEnhanced: number; // below 4.5:1
  lowestRatio: number;
  details: Array<{ selector: string; ratio: number; foreground: string; background: string }>;
}

export interface TouchTargetResult {
  controlsChecked: number;
  undersizedControls: Array<{ selector: string; width: number; height: number }>;
  allMeetMinimum: boolean;
}

export interface PlayerAccessibilityResult {
  keyboardNavigation: KeyboardNavigationResult;
  ariaLabels: AriaLabelResult;
  focusIndicators: FocusIndicatorResult;
  captionCustomization: CaptionCustomizationResult;
  controlContrast?: ContrastResult;
  touchTargets?: TouchTargetResult;
}

export interface KeyboardNavigationResult {
  canTabIntoPlayer: boolean;
  reachableControls: string[];
  unreachableControls: string[];
  tabStopsToPlay: number;
  tabStopsToCaptions: number;
  tabStopsToAD: number;
  controlsActivatableWithKeyboard: boolean;
}

export interface AriaLabelResult {
  labeledButtons: AriaButtonInfo[];
  unlabeledButtons: AriaButtonInfo[];
  playerHasRole: boolean;
  playerHasAccessibleName: boolean;
}

export interface AriaButtonInfo {
  selector: string;
  accessibleName: string | null;
  role: string | null;
}

export interface FocusIndicatorResult {
  controlsWithFocusIndicator: string[];
  controlsWithoutFocusIndicator: string[];
}

export interface CaptionCustomizationResult {
  hasFontSizeControl: boolean;
  hasColorControl: boolean;
  hasBackgroundControl: boolean;
  hasOpacityControl: boolean;
  hasPositionControl: boolean;
  detectedOptions: string[];
}

// --- EN 301 549 Clause 7 Mapping ---

export type ComplianceStatus = 'pass' | 'fail' | 'needs_review' | 'not_applicable';
export type Severity = 'critical' | 'major' | 'minor';

export interface StreamingFinding {
  clauseId: string;
  clauseTitle: string;
  status: ComplianceStatus;
  description: string;
  evidence: string;
  severity: Severity;
  helpText?: string;
}

// --- Top-level Result ---

import type { DrmCheckResult } from './drm-checker.js';
import type { LiveDetectionResult } from './live-detector.js';
import type { IframeCheckResult } from './iframe-checker.js';
import type { BitrateCheckResult } from './bitrate-checker.js';
import type { SDKKnownIssuesResult } from './sdk-known-issues.js';
import type { SignLanguageResult } from './sign-language-checker.js';

export interface StreamingAnalysisResult {
  playerDetected: boolean;
  playerType: string | null;
  playerVersion: string | null;
  players: DetectedPlayer[];
  captions: CaptionCheckResult;
  audioDescription: AudioDescriptionCheckResult;
  playerAccessibility: PlayerAccessibilityResult | null;
  manifests: ManifestInfo[];
  findings: StreamingFinding[];
  /** Human-readable notes about checks that could not be completed */
  warnings?: string[];
  drm?: DrmCheckResult;
  liveDetection?: LiveDetectionResult;
  iframeAccessibility?: IframeCheckResult;
  bitrateCheck?: BitrateCheckResult;
  sdkKnownIssues?: SDKKnownIssuesResult[];
  signLanguage?: SignLanguageResult;
}

// --- Module function signatures ---

export type AnalyzeStreamingPage = (page: Page) => Promise<StreamingAnalysisResult>;
