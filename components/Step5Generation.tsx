import React, { useState, useEffect, useRef } from 'react';
import { CompanyInfo, KeywordData, ContentType, PersonaConfig, SavedArticleRecord, AppState } from '../types';
import { generateArticle, generateCritique, refineArticle } from '../services/geminiService';
import { saveArticleToStorage } from '../services/storageService';
import { Loader2, Copy, Check, FileText, ArrowRight, Network, Save, SearchCheck, Wand2, ThumbsUp, Send } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { getAppStateFromStorage } from '../services/storageService';

interface Props {
  outline: string;
  keywordData: KeywordData;
  companyInfo: CompanyInfo;
  userInstructions: string; 
  articleType: ContentType;
  originalPillarKeyword: string;
  completedKeywords: string[];
  customInternalLinks: string;
  currentContent: string;
  pillarContent: string; 
  cannibalizationInsights: string; // NEW PROP
  onContentGenerated: (content: string) => void;
  onBack: () => void;
  onRestart: () => void;
  onSelectCluster: (keyword: string) => void;
}

const Step5Generation: React.FC<Props> = ({ 
  outline, 
  keywordData, 
  companyInfo, 
  userInstructions,
  articleType,
  originalPillarKeyword,
  completedKeywords,
  customInternalLinks,
  currentContent,
  pillarContent,
  cannibalizationInsights,
  onContentGenerated,
  onBack, 
  onRestart,
  onSelectCluster
}) => {
  const [content, setContent] = useState(currentContent || '');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [processingCluster, setProcessingCluster] = useState<string | null>(null);
  
  // Critique State
  const [critique, setCritique] = useState<string | null>(null);
  const [isCritiquing, setIsCritiquing] = useState(false);
  const [isRefining, setIsRefining] = useState(false);
  const [showCritiquePanel, setShowCritiquePanel] = useState(false);
  const [customRefineInstructions, setCustomRefineInstructions] = useState('');

  const generatedRef = useRef(false);

  // Quick Action Chips
  const quickActions = [
    "Viết dài hơn",
    "Thêm bảng so sánh",
    "Giọng văn vui vẻ hơn",
    "Thêm FAQ chi tiết",
    "Tối ưu Keyword"
  ];

  // Helper to save to history
  const saveToHistory = (contentToSave: string) => {
    const record: SavedArticleRecord = {
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        timestamp: Date.now(),
        keyword: keywordData.mainKeyword,
        type: articleType,
        content: contentToSave,
        companyName: companyInfo.companyName,
        niche: companyInfo.niche
      };
      saveArticleToStorage(record);
      setSaved(true);
  };

  const handleGenerate = async () => {
    if (currentContent) {
        setContent(currentContent);
        return;
    }

    if (generatedRef.current) return;
    generatedRef.current = true;
    setLoading(true);
    try {
       const persona: PersonaConfig = {
            companyName: companyInfo.companyName,
            industry: companyInfo.niche,
            pronouns: companyInfo.pronouns,
            contactInfo: companyInfo.contactPhone
        };
        
        const currentState = getAppStateFromStorage();
        const styleGuide = currentState?.pillarStyleGuide;

        const result = await generateArticle(
            keywordData.mainKeyword,
            articleType,
            [], 
            persona,
            userInstructions, 
            outline,
            keywordData.clusterPlan,
            customInternalLinks,
            pillarContent,
            styleGuide,
            cannibalizationInsights // Pass updated insights
        );

      setContent(result);
      onContentGenerated(result);
      saveToHistory(result);

      // --- AUTO TRIGGER CRITIQUE ---
      handleAutoCritique(result, persona);

    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleAutoCritique = async (articleContent: string, persona: PersonaConfig) => {
      setIsCritiquing(true);
      try {
          const critiqueResult = await generateCritique(articleContent, keywordData.mainKeyword, persona);
          setCritique(critiqueResult);
          setShowCritiquePanel(true);
      } catch (err) {
          console.error("Critique failed", err);
      } finally {
          setIsCritiquing(false);
      }
  };

  const handleRefineArticle = async () => {
      if (!critique || !content) return;
      
      setIsRefining(true);
      try {
        const persona: PersonaConfig = {
            companyName: companyInfo.companyName,
            industry: companyInfo.niche,
            pronouns: companyInfo.pronouns,
            contactInfo: companyInfo.contactPhone
        };

        const refinedContent = await refineArticle(
            content, 
            critique, 
            keywordData.mainKeyword, 
            persona,
            articleType,
            customRefineInstructions
        );
        
        setContent(refinedContent);
        onContentGenerated(refinedContent);
        saveToHistory(refinedContent);
        setShowCritiquePanel(false); 
        setCustomRefineInstructions(''); 
        alert("Bài viết đã được cải tiến thành công!");
      } catch (error) {
          console.error("Refine failed", error);
          alert("Có lỗi khi cải tiến bài viết.");
      } finally {
          setIsRefining(false);
      }
  };

  const addQuickAction = (action: string) => {
    setCustomRefineInstructions(prev => prev ? `${prev}, ${action}` : action);
  };

  const handleClusterSelect = async (cluster: string) => {
      setProcessingCluster(cluster);
      await new Promise(r => setTimeout(r, 100));
      onSelectCluster(cluster);
  };

  useEffect(() => {
    handleGenerate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 space-y-6 text-center animate-fade-in">
        <div className="relative">
          <div className="w-20 h-20 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin"></div>
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-indigo-600">
            <FileText size={24} />
          </div>
        </div>
        <div>
            <h3 className="text-xl font-bold text-gray-800">Kỹ Sư Xây Dựng Đang Thi Công Bài Viết...</h3>
            <p className="text-gray-500 mt-2 max-w-md mx-auto">
              Đang tuân thủ tuyệt đối "Bản vẽ thiết kế" của Kiến Trúc Sư.
            </p>
            <div className="mt-4 space-y-2 text-sm text-left inline-block bg-gray-50 p-4 rounded-lg border border-gray-200">
               <div className="flex items-center gap-2 text-indigo-700">
                  <Loader2 size={14} className="animate-spin" />
                  <span>Xây dựng khung H2/H3 (100% khớp dàn ý)...</span>
               </div>
               <div className="flex items-center gap-2 text-green-700">
                  <SearchCheck size={14} />
                  <span>Google Search: Xác thực số liệu & trích dẫn luật...</span>
               </div>
               <div className="flex items-center gap-2 text-blue-700">
                  <Network size={14} />
                  <span>Chèn link nội bộ "vô hình" (Contextual)...</span>
               </div>
            </div>
        </div>
      </div>
    );
  }

  if (isRefining) {
    return (
        <div className="flex flex-col items-center justify-center py-32 space-y-6 text-center animate-fade-in">
          <div className="relative">
            <div className="w-20 h-20 border-4 border-amber-200 border-t-amber-600 rounded-full animate-spin"></div>
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-amber-600">
              <Wand2 size={24} />
            </div>
          </div>
          <div>
              <h3 className="text-xl font-bold text-gray-800">Đang Sửa Lỗi & Cải Tiến...</h3>
              <p className="text-gray-500 mt-2 max-w-md mx-auto">
                Chuyên gia Fact-Checker đang rà soát lại toàn bộ số liệu và sửa lỗi dựa trên nguồn xác thực Google.
              </p>
          </div>
        </div>
      );
  }

  const availableClusters = keywordData.clusterKeywords.filter(k => 
    k !== keywordData.mainKeyword && !completedKeywords.includes(k)
  );

  return (
    <div className="space-y-6 h-full flex flex-col animate-fade-in relative">
      <div className="flex justify-between items-center pb-4 border-b">
        <div>
            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <CheckCircleIcon /> Hoàn thành: {keywordData.mainKeyword}
            </h2>
            {saved && (
                <div className="flex items-center gap-1 text-xs text-gray-500 mt-1 ml-10">
                    <Save size={12} className="text-green-500"/> Đã tự động lưu vào bộ nhớ trình duyệt
                </div>
            )}
        </div>
        <div className="flex gap-2">
          {isCritiquing && (
             <div className="flex items-center gap-2 px-3 py-2 bg-yellow-50 text-yellow-700 text-sm rounded-lg border border-yellow-200">
                <Loader2 size={14} className="animate-spin"/>
                Chuyên gia đang Fact-Check...
             </div>
          )}
          <button
            onClick={handleCopy}
            className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition"
          >
            {copied ? <Check size={18} className="text-green-600" /> : <Copy size={18} />}
            {copied ? "Đã sao chép" : "Sao chép Markdown"}
          </button>
        </div>
      </div>

      <div className="flex-1 flex gap-6 overflow-hidden">
          {/* Main Content Area */}
          <div className="flex-1 overflow-auto bg-white border border-gray-200 rounded-xl shadow-inner p-8 prose prose-indigo max-w-none">
            <ReactMarkdown
            components={{
                img: ({node, ...props}) => (
                <span className="block my-4">
                    <img {...props} className="rounded-lg shadow-md mx-auto max-w-full h-auto" alt={props.alt} />
                    <span className="block text-center text-sm text-gray-500 mt-1 italic">{props.alt}</span>
                </span>
                )
            }}
            >
                {content}
            </ReactMarkdown>
          </div>

          {/* Critique Panel */}
          {showCritiquePanel && critique && (
             <div className="w-1/3 min-w-[350px] bg-yellow-50 border border-yellow-200 rounded-xl shadow-lg flex flex-col animate-slide-in-right">
                <div className="p-4 border-b border-yellow-200 bg-yellow-100 rounded-t-xl flex justify-between items-center">
                    <h3 className="font-bold text-yellow-900 flex items-center gap-2">
                        <SearchCheck size={20} /> Audit Chuyên gia
                    </h3>
                    <button onClick={() => setShowCritiquePanel(false)} className="text-yellow-700 hover:text-yellow-900">
                        <ArrowRight size={20} />
                    </button>
                </div>
                
                <div className="p-4 overflow-y-auto flex-1 text-sm prose prose-sm prose-yellow max-h-[40vh]">
                    <ReactMarkdown>{critique}</ReactMarkdown>
                </div>

                <div className="p-4 border-t border-yellow-200 bg-white">
                    <label className="text-xs font-bold text-gray-700 mb-2 block flex items-center gap-1">
                        <Wand2 size={12}/> CHỈ ĐẠO CHỈNH SỬA THỦ CÔNG (TÙY CHỌN):
                    </label>
                    
                    <div className="flex flex-wrap gap-2 mb-3">
                        {quickActions.map((action, idx) => (
                            <button 
                                key={idx}
                                onClick={() => addQuickAction(action)}
                                className="text-[10px] px-2 py-1 bg-gray-100 hover:bg-indigo-50 text-gray-600 hover:text-indigo-600 rounded border border-gray-200 transition"
                            >
                                + {action}
                            </button>
                        ))}
                    </div>

                    <textarea 
                        value={customRefineInstructions}
                        onChange={(e) => setCustomRefineInstructions(e.target.value)}
                        placeholder="VD: Viết lại phần mở bài hấp dẫn hơn. Thêm ví dụ thực tế vào phần 2..."
                        className="w-full h-20 p-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none resize-none mb-3"
                    />

                    <div className="flex gap-2">
                        <button 
                            onClick={() => setShowCritiquePanel(false)}
                            className="flex-1 py-2 px-3 bg-gray-100 text-gray-600 rounded-lg hover:bg-gray-200 font-medium flex items-center justify-center gap-2 text-sm"
                        >
                            <ThumbsUp size={16} /> Giữ bài cũ
                        </button>
                        <button 
                            onClick={handleRefineArticle}
                            className="flex-1 py-2 px-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-medium flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition text-sm"
                        >
                            <Wand2 size={16} /> Cải tiến ngay
                        </button>
                    </div>
                </div>
             </div>
          )}
      </div>

      {/* Cluster Navigation Section */}
      <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-6 mt-4">
        <div className="flex items-start gap-4">
           <div className="p-3 bg-indigo-100 rounded-lg text-indigo-600">
              <Network size={24} />
           </div>
           <div className="flex-1">
              <h3 className="text-lg font-bold text-indigo-900 mb-1">
                {articleType === ContentType.PILLAR ? 'Triển khai Topic Cluster' : 'Tiếp tục viết bài Cluster khác'}
              </h3>
              <p className="text-indigo-700 text-sm mb-4">
                {availableClusters.length > 0 
                  ? "Chọn một từ khóa bên dưới để tiếp tục viết bài vệ tinh (Cluster Content) liên kết với bài Pillar này. Hệ thống sẽ ghi nhớ nội dung Pillar để tránh lặp lại và bắt chước giọng văn." 
                  : "Bạn đã hoàn thành tất cả các từ khóa trong cụm này!"}
              </p>
              
              {availableClusters.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {availableClusters.map((cluster, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleClusterSelect(cluster)}
                      disabled={!!processingCluster}
                      className="text-left px-4 py-3 bg-white border border-indigo-200 rounded-lg hover:border-indigo-400 hover:shadow-md transition group disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <div className="flex justify-between items-center">
                        <div className="flex flex-col">
                           <span className="text-sm font-medium text-gray-800 group-hover:text-indigo-600 line-clamp-1">{cluster}</span>
                           {processingCluster === cluster && <span className="text-[10px] text-indigo-500 animate-pulse">Đang phân tích Style Pillar...</span>}
                        </div>
                        {processingCluster === cluster ? <Loader2 size={16} className="animate-spin text-indigo-500"/> : <ArrowRight size={16} className="text-gray-300 group-hover:text-indigo-500" />}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-6 pt-4 border-t border-indigo-200 flex gap-4">
                 <button
                    onClick={onRestart}
                    className="text-sm font-medium text-gray-500 hover:text-gray-800"
                  >
                    Bắt đầu dự án mới (Reset)
                  </button>
              </div>
           </div>
        </div>
      </div>
    </div>
  );
};

const CheckCircleIcon = () => (
    <div className="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center text-green-600">
        <Check size={20} />
    </div>
);

export default Step5Generation;