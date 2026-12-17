export type SeverityLevel = "low" | "medium" | "high" | "critical";

export type IncidentStatus = "open" | "investigating" | "resolved";

export type IncidentOrigin = "backend" | "sample_preview";

export type NavSection =
  | "overview"
  | "new-incident"
  | "history"
  | "analysis"
  | "compare"
  | "memory";

export type OutcomeFeedback = "succeeded" | "partially_worked" | "failed";

export type ConfidenceLevel = "low" | "medium" | "high";

export interface IncidentCreatePayload {
  title: string;
  description: string;
  severity: SeverityLevel;
  service: string;
}

export interface IncidentOutcomeUpdatePayload {
  outcome: OutcomeFeedback;
  notes?: string;
}

export interface MemorySyncStatus {
  synced: boolean;
  bank_id: string;
  operation: string;
  error?: string | null;
}

export interface IncidentResponse {
  id: string;
  title: string;
  description: string;
  severity: SeverityLevel;
  service: string;
  status: IncidentStatus;
  outcome: OutcomeFeedback | null;
  outcome_notes?: string | null;
  outcome_updated_at?: string | null;
  created_at: string;
  updated_at?: string;
  memory_sync?: MemorySyncStatus | null;
}

export interface HealthResponse {
  status: string;
  environment: string;
  database_backend?: string;
  database_status?: string;
  ai_provider?: string;
  ai_configured?: boolean;
  ai_model?: string;
  memory_provider?: string;
  memory_configured?: boolean;
  memory_bank_id?: string;
  memory_base_url?: string;
  timestamp: string;
}

export interface AIHypothesisItem {
  hypothesis: string;
  affected_component: string;
  likelihood: ConfidenceLevel;
}

export interface AIRemediationStep {
  step_title: string;
  rationale: string;
  risk_level: ConfidenceLevel;
  diagnostic_command_preview?: string | null;
  read_only: boolean;
}

export interface VerifiedIncidentFacts {
  incident_id: string;
  title: string;
  service: string;
  severity: SeverityLevel;
  status: IncidentStatus;
  description: string;
  outcome: OutcomeFeedback | null;
  created_at: string;
}

export interface RecalledMemoryItem {
  id: string;
  text: string;
  memory_type: string;
  context?: string | null;
  tags: string[];
  metadata: Record<string, string>;
  scores?: Record<string, number> | null;
  occurred_at?: string | null;
  proof_count?: number | null;
}

export interface MemoryRecallResponse {
  bank_id: string;
  query: string;
  total_returned: number;
  results: RecalledMemoryItem[];
}

export interface ReflectInsightResponse {
  bank_id: string;
  query: string;
  insight_text: string;
  is_verified_fact: boolean;
  based_on_count: number;
  disclaimer: string;
}

export interface RetainedMemoryItem {
  id: string;
  text: string;
  fact_type?: string | null;
  context?: string | null;
  tags: string[];
  metadata: Record<string, string>;
  occurred_at?: string | null;
  document_id?: string | null;
}

export interface MemoryBankOverviewResponse {
  bank_id: string;
  base_url: string;
  total_memories: number;
  memories: RetainedMemoryItem[];
  mental_models_count: number;
}

export interface AIAnalysisDetails {
  analysis_id: string;
  analysis_mode: string;
  model_name: string;
  is_verified_fact: boolean;
  auto_execution_enabled: boolean;
  disclaimer: string;
  root_cause_hypotheses: AIHypothesisItem[];
  supporting_evidence: string[];
  confidence_level: ConfidenceLevel;
  confidence_rationale: string;
  recommended_remediations: AIRemediationStep[];
  prevention_suggestions: string[];
  recalled_memories_count?: number;
  recalled_memories?: RecalledMemoryItem[];
  reflect_summary?: string | null;
  created_at: string;
}

export interface IncidentAnalysisResponse {
  verified_facts: VerifiedIncidentFacts;
  ai_analysis: AIAnalysisDetails;
}

export interface MemoryComparisonDiff {
  memories_retrieved_count: number;
  memory_off_model: string;
  memory_on_model: string;
  memory_off_hypotheses_count: number;
  memory_on_hypotheses_count: number;
  memory_off_remediations_count: number;
  memory_on_remediations_count: number;
  recalled_memory_ids: string[];
  comparison_note: string;
}

export interface MemoryComparisonResponse {
  incident_id: string;
  memory_off: IncidentAnalysisResponse;
  memory_on: IncidentAnalysisResponse;
  recalled_memories: RecalledMemoryItem[];
  reflect_insight?: ReflectInsightResponse | null;
  diff: MemoryComparisonDiff;
}

export interface SampleRootCausePreview {
  hypothesis: string;
  confidenceLabel: string;
  evidenceUsed: string[];
  affectedLayer: string;
}

export interface SampleMemoryMatch {
  id: string;
  incidentRef: string;
  service: string;
  similarity: string;
  hindsightLayer: "Experience" | "Observation" | "Mental Model";
  summary: string;
  pastOutcome: OutcomeFeedback;
  pastFix: string;
  occurredAt: string;
}

export interface SampleRecommendation {
  id: string;
  stepTitle: string;
  rationale: string;
  riskLevel: "low" | "medium" | "high";
  readOnlyCommandPreview?: string;
}

export interface DashboardIncident {
  id: string;
  title: string;
  description: string;
  severity: SeverityLevel;
  service: string;
  status: IncidentStatus;
  createdAt: string;
  origin: IncidentOrigin;
  errorSignature?: string;
  latestAnalysis?: IncidentAnalysisResponse | null;
  recalledMemories?: RecalledMemoryItem[] | null;
  latestComparison?: MemoryComparisonResponse | null;
  sampleAnalysis?: SampleRootCausePreview;
  sampleMemories?: SampleMemoryMatch[];
  sampleRecommendations?: SampleRecommendation[];
  recordedOutcome?: OutcomeFeedback;
  outcomeUpdatedAt?: string | null;
}
