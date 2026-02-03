import React, { useState } from 'react';
import { KeywordData, ContentType, PersonaConfig, ClusterPlanItem } from '../types';
import { Search, Loader2, Network, Plus, Trash2, PenLine } from 'lucide-react';
import { generateClusterPlan } from '../services/geminiService';

interface Props {
  niche: string;
  data: KeywordData;
  onChange: (data: KeywordData) => void;
  onNext: () => void;
  onBack: () => void;
}

const Step2Analysis: React.FC<Props> = ({ niche, data, onChange, onNext, onBack }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualKeyword, setManualKeyword] = useState("");

  const handleAnalyze = async () => {
    if (!data.mainKeyword) return;
    setLoading(true);
    setError(null);
    try {
      // Create a mock persona config from available data for the service call
      const mockPersona: PersonaConfig = {
          companyName: 'My Company',
          industry: niche,
          pronouns: 'We',
          contactInfo: ''
      };

      const plan = await generateClusterPlan(data.mainKeyword, mockPersona);
      
      const mainIntent = plan.find(p => p.type === ContentType.PILLAR)?.intent || "General Info";
      const clusters = plan.filter(p => p.type === ContentType.CLUSTER).map(p => p.keyword);

      onChange({
        ...data,
        intent: mainIntent,
        clusterKeywords: clusters,
        clusterPlan: plan
      });
    } catch (err) {
      setError("Có lỗi khi phân tích từ khóa. Vui lòng thử lại.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleAddManualKeyword = () => {
    if (!manualKeyword.trim()) return;
    
    // Check if keyword already exists
    if (data.clusterKeywords.includes(manualKeyword.trim())) {
      alert("Từ khóa này đã có trong danh sách!");
      return;
    }

    const newKeyword = manualKeyword.trim();
    
    // Create a new plan item for the manual keyword
    // Since we don't use AI here, we create a placeholder title/intent
    const newItem: ClusterPlanItem = {
      keyword: newKeyword,
      title: `(Thủ công) ${newKeyword}`,
      intent: "Người dùng thêm thủ công",
      type: ContentType.CLUSTER,
      status: 'PENDING'
    };

    onChange({
      ...data,
      clusterKeywords: [...data.clusterKeywords, newKeyword],
      clusterPlan: [...data.clusterPlan, newItem]
    });
    
    setManualKeyword("");
  };

  const handleRemoveKeyword = (keywordToRemove: string) => {
    onChange({
      ...data,
      clusterKeywords: data.clusterKeywords.filter(k => k !== keywordToRemove),
      clusterPlan: data.clusterPlan.filter(p => p.keyword !== keywordToRemove)
    });
  };

  const hasAnalysis = data.clusterPlan.length > 0; // Check plan length instead of just keywords

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="text-center mb-6">
        <h2 className="text-2xl font-bold text-gray-800">Phân tích Từ Khóa & Topic Cluster (Real-time)</h2>
        <p className="text-gray-500">Hệ thống sẽ dùng Google Search để xác thực nhu cầu tìm kiếm thực tế.</p>
      </div>

      <div className="flex gap-4 items-end">
        <div className="flex-1 space-y-2">
          <label className="block text-sm font-medium text-gray-700">Từ khóa chính (Main Keyword)</label>
          <input
            type="text"
            value={data.mainKeyword}
            onChange={(e) => onChange({ ...data, mainKeyword: e.target.value })}
            placeholder="VD: thiết kế nội thất chung cư"
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
            onKeyDown={(e) => e.key === 'Enter' && handleAnalyze()}
          />
        </div>
        <button
          onClick={handleAnalyze}
          disabled={loading || !data.mainKeyword}
          className="px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:bg-gray-400 transition h-[42px] flex items-center gap-2"
        >
          {loading ? <Loader2 className="animate-spin" size={20} /> : <Search size={20} />}
          Phân tích
        </button>
      </div>

      {error && <div className="text-red-500 text-sm">{error}</div>}

      {hasAnalysis && (
        <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-indigo-700 font-semibold border-b pb-2">
            <Network size={20} />
            Kế hoạch Topic Cluster
          </div>
          
          <div>
            <span className="font-medium text-gray-700">Search Intent (Pillar):</span>
            <p className="text-gray-600 italic mt-1">{data.intent}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
             {/* Left Column: Pillar Info */}
             <div className="p-4 bg-indigo-50 rounded-lg border border-indigo-100 relative h-fit">
                <div className="absolute -top-3 left-3 bg-indigo-600 text-white text-xs px-2 py-1 rounded">PILLAR PAGE</div>
                <h4 className="font-bold text-lg text-indigo-900 mt-2">{data.mainKeyword}</h4>
                <p className="text-xs text-indigo-700 mt-1">Bài viết trụ cột (12.000+ từ)</p>
             </div>
             
             {/* Right Column: Cluster List & Manual Input */}
             <div className="space-y-3">
                <div className="flex items-center justify-between">
                   <h5 className="font-medium text-gray-700 text-sm">CLUSTER CONTENT ({data.clusterKeywords.length} bài):</h5>
                </div>
                
                {/* Scrollable List if too many items */}
                <div className="max-h-[300px] overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                  {data.clusterKeywords.map((k, idx) => (
                    <li key={idx} className="flex flex-col text-sm text-gray-600 bg-gray-50 p-3 rounded border border-gray-100 relative group">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-2 h-2 bg-green-400 rounded-full flex-shrink-0"></div>
                          <span className="font-medium break-words">{k}</span>
                        </div>
                        <button 
                          onClick={() => handleRemoveKeyword(k)}
                          className="text-gray-400 hover:text-red-500 p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                          title="Xóa từ khóa này"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <span className="text-xs text-gray-400 ml-4 mt-1 line-clamp-1">
                        {data.clusterPlan.find(p => p.keyword === k)?.intent || "Intent tùy chỉnh"}
                      </span>
                    </li>
                  ))}
                </div>

                {/* Manual Input Area */}
                <div className="pt-2 border-t border-dashed border-gray-200">
                    <label className="text-xs font-semibold text-gray-500 mb-1 block flex items-center gap-1">
                        <PenLine size={12}/> Thêm bài vệ tinh thủ công:
                    </label>
                    <div className="flex gap-2">
                        <input 
                            type="text"
                            value={manualKeyword}
                            onChange={(e) => setManualKeyword(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleAddManualKeyword()}
                            placeholder="Nhập từ khóa cluster muốn viết..."
                            className="flex-1 text-sm px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                        />
                        <button 
                            onClick={handleAddManualKeyword}
                            disabled={!manualKeyword.trim()}
                            className="bg-gray-100 hover:bg-indigo-600 hover:text-white text-gray-600 px-3 py-2 rounded-lg transition-colors disabled:opacity-50"
                        >
                            <Plus size={18} />
                        </button>
                    </div>
                </div>

             </div>
          </div>
        </div>
      )}

      <div className="flex justify-between pt-6">
        <button onClick={onBack} className="text-gray-600 hover:text-gray-900 font-medium">
          Quay lại
        </button>
        <button
          onClick={onNext}
          disabled={!hasAnalysis}
          className={`px-6 py-2 rounded-lg text-white font-medium transition shadow-lg ${
            hasAnalysis ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-gray-400 cursor-not-allowed'
          }`}
        >
          Tiếp tục
        </button>
      </div>
    </div>
  );
};

export default Step2Analysis;