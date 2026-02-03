
import React, { useState, useEffect } from 'react';
import { AppStep, AppState, INITIAL_STATE, ContentType, SavedArticleRecord } from './types';
import Step1Config from './components/Step1Config';
import Step2Analysis from './components/Step2Analysis';
import Step3Competitors from './components/Step3Competitors';
import Step4Outline from './components/Step4Outline';
import Step5Generation from './components/Step5Generation';
import HistoryModal from './components/HistoryModal';
import ApiKeyModal from './components/ApiKeyModal';
import { Layers, History, Key } from 'lucide-react';
import { getAppStateFromStorage, saveAppStateToStorage, getSavedArticlesFromStorage } from './services/storageService';
import { extractWritingStyle } from './services/geminiService';

export default function App() {
  // Load initial state from storage if available
  const [state, setState] = useState<AppState>(() => {
    const savedState = getAppStateFromStorage();
    return savedState || INITIAL_STATE;
  });
  
  const [showHistory, setShowHistory] = useState(false);
  const [showApiKeys, setShowApiKeys] = useState(false);

  // Auto-save state to local storage whenever it changes
  useEffect(() => {
    saveAppStateToStorage(state);
  }, [state]);

  const updateState = (updates: Partial<AppState>) => {
    setState((prev) => ({ ...prev, ...updates }));
  };

  /**
   * API Key Rotation Logic:
   * Selects the next key and updates the environment variable process.env.API_KEY.
   * This is called before any service request.
   */
  const rotateApiKey = () => {
    if (!state.apiKeys || state.apiKeys.length === 0) return;
    
    const key = state.apiKeys[state.currentKeyIndex];
    // Update the environment variable for the proxy in geminiService.ts
    process.env.API_KEY = key;
    
    // Increment index for next time
    const nextIndex = (state.currentKeyIndex + 1) % state.apiKeys.length;
    updateState({ currentKeyIndex: nextIndex });
    
    console.debug(`Rotating API Key... Using key index: ${state.currentKeyIndex}`);
  };

  const nextStep = () => {
    // Rotate key before step transitions that might trigger background logic
    rotateApiKey();
    
    if (state.step === AppStep.ANALYSIS) {
        setState(prev => ({
            ...prev,
            step: prev.step + 1,
            originalPillarKeyword: prev.keywordData.mainKeyword,
            articleType: ContentType.PILLAR
        }));
    } else {
        setState((prev) => ({ ...prev, step: prev.step + 1 }));
    }
  };

  const prevStep = () => {
    setState((prev) => ({ ...prev, step: prev.step - 1 }));
  };

  const restart = () => {
    // When restarting, we reset to INITIAL_STATE, but preserve API keys
    setState({ 
      ...INITIAL_STATE, 
      step: AppStep.CONFIG,
      apiKeys: state.apiKeys,
      currentKeyIndex: state.currentKeyIndex
    });
  };

  const handleContinueFromPillar = async (pillar: SavedArticleRecord) => {
      rotateApiKey();
      // Find related clusters in history for context
      const allHistory = getSavedArticlesFromStorage();
      const relatedArticles = allHistory.filter(a => 
        a.keyword !== pillar.keyword && 
        (a.content.includes(pillar.keyword) || pillar.content.includes(a.keyword))
      );

      const historyContext = [
          { keyword: pillar.keyword, content: pillar.content, type: pillar.type },
          ...relatedArticles.map(a => ({ keyword: a.keyword, content: a.content, type: a.type }))
      ];

      // Extract style DNA from the old pillar
      let styleGuide = '';
      try {
          styleGuide = await extractWritingStyle(pillar.content);
      } catch (e) {
          console.error("Style extraction failed", e);
      }

      // Jump to Step 2 (Analysis) with pre-filled pillar data
      setState(prev => ({
          ...prev,
          step: AppStep.ANALYSIS,
          articleType: ContentType.PILLAR, 
          originalPillarKeyword: pillar.keyword,
          pillarContent: pillar.content,
          pillarStyleGuide: styleGuide,
          companyInfo: {
              ...prev.companyInfo,
              companyName: pillar.companyName,
              niche: pillar.niche
          },
          keywordData: {
              ...prev.keywordData,
              mainKeyword: pillar.keyword
          },
          clusterContext: historyContext,
          completedKeywords: historyContext.map(c => c.keyword)
      }));
  };

  const handleSelectCluster = async (clusterKeyword: string) => {
    rotateApiKey();
    // Add current keyword to completed list
    const newCompleted = [...state.completedKeywords, state.keywordData.mainKeyword];
    
    // Determine the current article content just finished
    const finishedArticleContent = state.currentArticleContent;
    const finishedKeyword = state.keywordData.mainKeyword;
    const finishedType = state.articleType;

    // Update Cluster Context with the article that was just finished
    const newClusterContext = [
        ...state.clusterContext,
        { keyword: finishedKeyword, content: finishedArticleContent, type: finishedType }
    ];

    // Determine the pillar content source
    const pillarContentToMemory = state.articleType === ContentType.PILLAR 
        ? state.currentArticleContent 
        : state.pillarContent;
    
    let currentStyleGuide = state.pillarStyleGuide;
    if (!currentStyleGuide && pillarContentToMemory) {
        try {
            currentStyleGuide = await extractWritingStyle(pillarContentToMemory);
        } catch (e) {
            console.error("Failed to extract style", e);
        }
    }

    // Reset necessary state for the new article cycle
    setState(prev => ({
        ...prev,
        step: AppStep.COMPETITORS, 
        articleType: ContentType.CLUSTER,
        keywordData: {
            ...prev.keywordData,
            mainKeyword: clusterKeyword, 
        },
        competitorData: {
            competitors: [], 
            insights: ''
        },
        userInstructions: '', 
        outline: '', 
        serpIntentAnalysis: '', 
        customInternalLinks: '', 
        currentArticleContent: '', 
        finalContent: null,
        pillarContent: pillarContentToMemory, 
        pillarStyleGuide: currentStyleGuide, 
        cannibalizationInsights: '', 
        completedKeywords: newCompleted,
        clusterContext: newClusterContext, 
    }));
  };

  // Progress bar calculation
  const progress = (state.step / 5) * 100;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-indigo-600 p-2 rounded-lg text-white">
              <Layers size={24} />
            </div>
            <div>
              <h1 className="font-bold text-gray-900 text-lg leading-tight">SEO Content Master</h1>
              <p className="text-xs text-gray-500">
                  {state.articleType === ContentType.PILLAR ? 'Chiến lược Pillar Page' : `Cluster: ${state.keywordData.mainKeyword}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
             <button 
                onClick={() => setShowApiKeys(true)}
                className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
                title="Cấu hình API Keys"
             >
                <Key size={16} />
                <span className="hidden lg:inline">API Keys</span>
                {state.apiKeys.length > 0 && (
                  <span className="bg-indigo-600 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center">
                    {state.apiKeys.length}
                  </span>
                )}
             </button>
             <button 
                onClick={() => setShowHistory(true)}
                className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
             >
                <History size={16} />
                <span className="hidden sm:inline">Lịch sử</span>
             </button>
             <div className="hidden sm:block text-sm font-medium text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full">
                Bước {state.step}/5
            </div>
          </div>
        </div>
        {/* Progress Line */}
        <div className="h-1 bg-gray-100 w-full">
          <div 
            className="h-full bg-indigo-600 transition-all duration-500 ease-out" 
            style={{ width: `${progress}%` }}
          />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8">
        <div className="bg-white rounded-2xl shadow-xl border border-gray-100 p-6 md:p-8 min-h-[600px] flex flex-col">
          
          {state.step === AppStep.CONFIG && (
            <Step1Config
              data={state.companyInfo}
              onChange={(info) => updateState({ companyInfo: info })}
              onNext={nextStep}
            />
          )}

          {state.step === AppStep.ANALYSIS && (
            <Step2Analysis
              niche={state.companyInfo.niche}
              data={state.keywordData}
              onChange={(data) => updateState({ keywordData: data })}
              onNext={nextStep}
              onBack={prevStep}
            />
          )}

          {state.step === AppStep.COMPETITORS && (
            <Step3Competitors
              mainKeyword={state.keywordData.mainKeyword}
              data={state.competitorData}
              userInstructions={state.userInstructions}
              onChange={(data) => updateState({ competitorData: data })}
              onUserInstructionsChange={(val) => updateState({ userInstructions: val })}
              onNext={nextStep}
              onBack={() => {
                  if (state.articleType === ContentType.CLUSTER) {
                      const confirm = window.confirm("Quay lại sẽ hủy bỏ bài viết Cluster hiện tại. Bạn có chắc không?");
                      if(confirm) restart();
                  } else {
                      prevStep();
                  }
              }}
            />
          )}

          {state.step === AppStep.OUTLINE && (
            <Step4Outline
              keywordData={state.keywordData}
              competitorInsights={state.competitorData.insights}
              userInstructions={state.userInstructions}
              companyInfo={state.companyInfo}
              outline={state.outline}
              articleType={state.articleType}
              serpIntentAnalysis={state.serpIntentAnalysis}
              originalPillarKeyword={state.originalPillarKeyword}
              customInternalLinks={state.customInternalLinks}
              pillarContent={state.pillarContent} 
              clusterContext={state.clusterContext} 
              cannibalizationInsights={state.cannibalizationInsights} 
              onOutlineChange={(outline) => updateState({ outline })}
              onCustomLinksChange={(links) => updateState({ customInternalLinks: links })}
              onSerpIntentAnalysisChange={(analysis) => updateState({ serpIntentAnalysis: analysis })}
              onCannibalizationAnalysis={(analysis) => updateState({ cannibalizationInsights: analysis })} 
              onNext={nextStep}
              onBack={prevStep}
            />
          )}

          {state.step === AppStep.GENERATION && (
            <Step5Generation
              outline={state.outline}
              keywordData={state.keywordData}
              companyInfo={state.companyInfo}
              userInstructions={state.userInstructions}
              articleType={state.articleType}
              originalPillarKeyword={state.originalPillarKeyword}
              completedKeywords={state.completedKeywords}
              customInternalLinks={state.customInternalLinks}
              currentContent={state.currentArticleContent}
              pillarContent={state.pillarContent} 
              cannibalizationInsights={state.cannibalizationInsights} 
              onContentGenerated={(content) => updateState({ currentArticleContent: content })}
              onBack={prevStep}
              onRestart={restart}
              onSelectCluster={handleSelectCluster}
            />
          )}

        </div>
      </main>

      <footer className="py-6 text-center text-gray-400 text-sm">
        <p>©2025 SEO Content Master AI by Hello Kitty.</p>
      </footer>

      {/* History Modal */}
      <HistoryModal 
        isOpen={showHistory} 
        onClose={() => setShowHistory(false)} 
        onContinueFromPillar={handleContinueFromPillar}
      />

      {/* API Key Modal */}
      <ApiKeyModal
        isOpen={showApiKeys}
        onClose={() => setShowApiKeys(false)}
        apiKeys={state.apiKeys}
        onSave={(keys) => updateState({ apiKeys: keys, currentKeyIndex: 0 })}
      />
    </div>
  );
}
