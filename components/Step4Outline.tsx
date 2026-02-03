import React, { useState, useEffect, useRef } from 'react';
import { CompanyInfo, KeywordData, ContentType, PersonaConfig } from '../types';
import { generateOutline, analyzeKeywordCannibalization, analyzeSerpIntent } from '../services/geminiService';
import { Loader2, Edit3, CheckCircle, Link as LinkIcon, ShieldAlert, Search } from 'lucide-react';
import ReactMarkdown from 'react-markdown';

interface Props {
  keywordData: KeywordData;
  competitorInsights: string;
  userInstructions: string; 
  companyInfo: CompanyInfo;
  outline: string;
  articleType: ContentType;
  serpIntentAnalysis: string; // NEW
  originalPillarKeyword: string;
  customInternalLinks: string; 
  pillarContent: string;
  clusterContext: { keyword: string; content: string; type: ContentType }[];
  cannibalizationInsights: string;
  onOutlineChange: (outline: string) => void;
  onCustomLinksChange: (links: string) => void;
  onSerpIntentAnalysisChange: (analysis: string) => void; // NEW
  onCannibalizationAnalysis: (analysis: string) => void;
  onNext: () => void;
  onBack: () => void;
}

const Step4Outline: React.FC<Props> = ({ 
  keywordData, 
  competitorInsights, 
  userInstructions, 
  companyInfo, 
  outline,
  articleType,
  serpIntentAnalysis,
  originalPillarKeyword,
  customInternalLinks,
  pillarContent,
  clusterContext,
  cannibalizationInsights,
  onOutlineChange, 
  onCustomLinksChange,
  onSerpIntentAnalysisChange,
  onCannibalizationAnalysis,
  onNext, 
  onBack 
}) => {
  // Fix: Added missing useState for loading state
  const [loading, setLoading] = useState(false);
  // Fix: Added missing useState for cannibalization analysis state
  const [analyzingCannibalization, setAnalyzingCannibalization] = useState(false);
  // Fix: Added missing useState for SERP analysis state
  const [analyzingSerp, setAnalyzingSerp] = useState(false);
  // Fix: Added missing useState for editing state
  const [isEditing, setIsEditing] = useState(false);
  // Fix: Added missing useRef for initialization tracking
  const initialized = useRef(false);

  // Fix: Added missing useEffect for triggering the generation process
  useEffect(() => {
    const runProcess = async () => {
      if (initialized.current) return;
      
      // If outline already exists, don't regenerate anything unless forced
      if (outline) return;

      initialized.current = true;
      
      try {
        const persona: PersonaConfig = {
            companyName: companyInfo.companyName,
            industry: companyInfo.niche,
            pronouns: companyInfo.pronouns,
            contactInfo: companyInfo.contactPhone
        };

        // STEP 1: CANNIBALIZATION ANALYSIS (If Cluster)
        let currentCannibalInsights = cannibalizationInsights;
        if (articleType === ContentType.CLUSTER && clusterContext.length > 0 && !currentCannibalInsights) {
             setAnalyzingCannibalization(true);
             try {
                currentCannibalInsights = await analyzeKeywordCannibalization(keywordData.mainKeyword, clusterContext);
                onCannibalizationAnalysis(currentCannibalInsights);
             } catch (err) {
                 console.error("Cannibalization check failed", err);
             } finally {
                 setAnalyzingCannibalization(false);
             }
        }

        // STEP 2: SERP INTENT ANALYSIS (New Stage)
        let currentSerpInsights = serpIntentAnalysis;
        if (!currentSerpInsights) {
            setAnalyzingSerp(true);
            try {
                currentSerpInsights = await analyzeSerpIntent(keywordData.mainKeyword);
                onSerpIntentAnalysisChange(currentSerpInsights);
            } catch (err) {
                console.error("SERP scan failed", err);
            } finally {
                setAnalyzingSerp(false);
            }
        }

        // STEP 3: GENERATE OUTLINE
        setLoading(true);

        const combinedInstructions = `
        ${competitorInsights ? `COMPETITOR STRATEGY INSIGHTS: ${competitorInsights}` : ''}
        ${userInstructions ? `SPECIFIC USER REQUESTS: ${userInstructions}` : ''}
        CONTEXT: ${articleType === ContentType.CLUSTER ? `This is a Cluster article linking back to Pillar: ${originalPillarKeyword}` : 'This is the main Pillar article.'}
        `;

        const result = await generateOutline(
          keywordData.mainKeyword, 
          articleType, 
          persona,
          combinedInstructions,
          pillarContent,
          currentCannibalInsights,
          currentSerpInsights // Pass fresh SERP insights
        );
        onOutlineChange(result);
      } catch (error) {
        console.error(error);
      } finally {
        setLoading(false);
        setAnalyzingCannibalization(false);
        setAnalyzingSerp(false);
      }
    };

    runProcess();
  }, [keywordData, competitorInsights, userInstructions, companyInfo, outline, onOutlineChange, articleType, originalPillarKeyword, pillarContent, clusterContext, cannibalizationInsights, onCannibalizationAnalysis, serpIntentAnalysis, onSerpIntentAnalysisChange]);

  return (
    <div className="space-y-6 animate-fade-in h-full flex flex-col">
      <div className="text-center mb-2">
        <h2 className="text-2xl font-bold text-gray-800">Dàn ý bài viết ({articleType === ContentType.PILLAR ? 'Pillar' : 'Cluster'})</h2>
        <p className="text-gray-500">AI đang lập kế hoạch chi tiết để tối ưu hóa SEO Onpage.</p>
      </div>

      {analyzingCannibalization ? (
         <div className="flex flex-col items-center justify-center py-20 bg-orange-50 rounded-xl border border-orange-100">
           <div className="relative">
             <div className="w-16 h-16 border-4 border-orange-200 border-t-orange-500 rounded-full animate-spin"></div>
             <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-orange-500">
               <ShieldAlert size={20} />
             </div>
           </div>
           <p className="text-orange-800 font-semibold mt-4">Đang kiểm tra "Cross-Cluster Cannibalization"...</p>
         </div>
      ) : analyzingSerp ? (
        <div className="flex flex-col items-center justify-center py-20 bg-blue-50 rounded-xl border border-blue-100">
          <div className="relative">
            <div className="w-16 h-16 border-4 border-blue-200 border-t-blue-500 rounded-full animate-spin"></div>
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-blue-500">
              <Search size={20} />
            </div>
          </div>
          <p className="text-blue-800 font-semibold mt-4">Đang quét Ý định Tìm kiếm thực tế (SERP Scan)...</p>
          <p className="text-sm text-blue-600 mt-1">Phân tích Top 10 đối thủ để xác định định dạng bài viết Google ưu tiên.</p>
        </div>
      ) : loading ? (
        <div className="flex flex-col items-center justify-center py-20">
          <Loader2 className="animate-spin text-indigo-600 mb-4" size={48} />
          <p className="text-gray-600">Đang phác thảo dàn ý tối ưu SEO...</p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col gap-6">
           
           <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Cannibalization Report Display */}
              {cannibalizationInsights && (
                  <div className="bg-orange-50 p-4 rounded-xl border border-orange-200 shadow-sm animate-fade-in">
                      <h3 className="flex items-center gap-2 font-bold text-orange-800 mb-2">
                          <ShieldAlert size={18} /> Cross-Cannibalization
                      </h3>
                      <div className="prose prose-sm prose-orange max-w-none max-h-32 overflow-y-auto custom-scrollbar pr-2">
                          <ReactMarkdown>{cannibalizationInsights}</ReactMarkdown>
                      </div>
                  </div>
              )}

              {/* SERP Intent Analysis Display */}
              {serpIntentAnalysis && (
                  <div className="bg-blue-50 p-4 rounded-xl border border-blue-200 shadow-sm animate-fade-in">
                      <h3 className="flex items-center gap-2 font-bold text-blue-800 mb-2">
                          <Search size={18} /> SERP Intent Scan
                      </h3>
                      <div className="prose prose-sm prose-blue max-w-none max-h-32 overflow-y-auto custom-scrollbar pr-2">
                          <ReactMarkdown>{serpIntentAnalysis}</ReactMarkdown>
                      </div>
                  </div>
              )}
           </div>

           {/* Outline Editor */}
           <div className="flex flex-col min-h-[300px] flex-1">
              <div className="flex justify-between items-center mb-2">
                  <span className="text-sm font-semibold text-gray-700 uppercase tracking-wider">Editor Markdown</span>
                  <button 
                    onClick={() => setIsEditing(!isEditing)}
                    className="text-indigo-600 hover:text-indigo-800 text-sm flex items-center gap-1"
                  >
                    {isEditing ? <CheckCircle size={14}/> : <Edit3 size={14}/>}
                    {isEditing ? "Xong" : "Chỉnh sửa"}
                  </button>
              </div>
              <textarea
                className="w-full flex-1 p-4 border border-gray-300 rounded-xl font-mono text-sm bg-gray-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none resize-none shadow-inner"
                value={outline}
                onChange={(e) => onOutlineChange(e.target.value)}
                placeholder="# Tiêu đề..."
              />
           </div>

           {/* Custom Internal Links Section */}
           <div className="bg-indigo-50 p-4 rounded-xl border border-indigo-100">
              <label className="block text-sm font-bold text-indigo-900 mb-2 flex items-center gap-2">
                <LinkIcon size={16} /> Danh sách bài viết cần liên kết (Internal Links) - Tùy chọn
              </label>
              <textarea
                value={customInternalLinks}
                onChange={(e) => onCustomLinksChange(e.target.value)}
                placeholder={"Nhập danh sách link cần chèn vào bài.\nVí dụ:\n- https://website.com/bai-viet-a (Từ khóa: dịch vụ a)\n- https://website.com/bai-viet-b"}
                className="w-full h-24 p-3 border border-indigo-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
              />
              <p className="text-xs text-indigo-600 mt-2">
                * AI sẽ <b>BẮT BUỘC</b> tìm ngữ cảnh phù hợp để chèn các link này vào bài viết một cách tự nhiên nhất.
              </p>
           </div>
        </div>
      )}

      <div className="flex justify-between pt-4">
        <button onClick={onBack} disabled={loading || analyzingCannibalization || analyzingSerp} className="text-gray-600 hover:text-gray-900 font-medium">
          Quay lại
        </button>
        <button
          onClick={onNext}
          disabled={loading || analyzingCannibalization || analyzingSerp || !outline}
          className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-medium shadow-lg disabled:opacity-50"
        >
          Xác nhận & Viết bài
        </button>
      </div>
    </div>
  );
};

export default Step4Outline;