
export enum AppStep {
  CONFIG = 1,
  ANALYSIS = 2,
  COMPETITORS = 3,
  OUTLINE = 4,
  GENERATION = 5,
}

export enum ContentType {
  PILLAR = 'PILLAR',
  CLUSTER = 'CLUSTER'
}

export interface PersonaConfig {
  companyName: string;
  industry: string;
  pronouns: string;
  contactInfo: string;
}

export interface SavedArticle {
  keyword: string;
  urlSlug: string;
  title: string;
  type: ContentType;
}

// Interface for persistent storage
export interface SavedArticleRecord {
  id: string;
  timestamp: number;
  keyword: string;
  type: ContentType;
  content: string;
  companyName: string;
  niche: string;
}

export interface ClusterPlanItem {
  keyword: string;
  title: string;
  intent: string;
  type: ContentType;
  status: 'PENDING' | 'DONE';
}

export interface CompanyInfo {
  niche: string;
  tone: string;
  pronouns: string;
  companyName: string;
  contactPhone: string;
}

export interface KeywordData {
  mainKeyword: string;
  clusterKeywords: string[];
  clusterPlan: ClusterPlanItem[]; // Added for new service logic
  intent: string;
}

export interface CompetitorContent {
  id: string;
  name: string;
  content: string;
}

export interface CompetitorAnalysis {
  competitors: CompetitorContent[]; // Changed from urls: string[]
  insights: string;
}

export interface GeneratedContent {
  title: string;
  metaDescription: string;
  content: string; // Markdown
  jsonLd: string;
  keyTakeaways: string[];
  faq: { question: string; answer: string }[];
}

export interface AppState {
  step: AppStep;
  companyInfo: CompanyInfo;
  keywordData: KeywordData;
  competitorData: CompetitorAnalysis;
  userInstructions: string; // NEW: Manual instructions from Step 3
  outline: string;
  serpIntentAnalysis: string; // NEW: SERP Intent Analysis result
  customInternalLinks: string; // New field for manual internal links
  currentArticleContent: string; // New field to persist Step 5 content
  pillarContent: string; // Stores the content of the Pillar page for context memory
  pillarStyleGuide: string; // NEW FIELD: Stores the extracted tone/voice DNA of the Pillar
  cannibalizationInsights: string; // NEW FIELD: Stores Cannibalization analysis
  finalContent: GeneratedContent | null;
  isLoading: boolean;
  error: string | null;
  // New fields for Pillar/Cluster workflow
  articleType: ContentType; // Updated to use Enum
  originalPillarKeyword: string; // The root keyword for the project
  completedKeywords: string[]; // List of keywords already processed
  clusterContext: { keyword: string; content: string; type: ContentType }[]; // NEW: Stores all completed articles in current session
  // API Key Rotation
  apiKeys: string[];
  currentKeyIndex: number;
}

export const INITIAL_STATE: AppState = {
  step: AppStep.CONFIG,
  companyInfo: {
    niche: '',
    tone: 'Chuyên gia, Tin cậy & Dễ hiểu',
    pronouns: 'mình / các bạn',
    companyName: '',
    contactPhone: '',
  },
  keywordData: {
    mainKeyword: '',
    clusterKeywords: [],
    clusterPlan: [],
    intent: '',
  },
  competitorData: {
    competitors: [],
    insights: '',
  },
  userInstructions: '', // Initialize empty
  outline: '',
  serpIntentAnalysis: '',
  customInternalLinks: '',
  currentArticleContent: '',
  pillarContent: '', 
  pillarStyleGuide: '', 
  cannibalizationInsights: '',
  finalContent: null,
  isLoading: false,
  error: null,
  articleType: ContentType.PILLAR,
  originalPillarKeyword: '',
  completedKeywords: [],
  clusterContext: [],
  apiKeys: [],
  currentKeyIndex: 0,
};
