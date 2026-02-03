import React, { useState, useEffect } from 'react';
import { CompetitorAnalysis, CompetitorContent } from '../types';
import { FileText, Plus, Trash2, Loader2, Zap, ChevronDown, ChevronUp, Bot, PenTool, CheckCircle2, AlertCircle, Search, ArrowRight } from 'lucide-react';
import { analyzeCompetitors } from '../services/geminiService';

interface Props {
  mainKeyword: string;
  data: CompetitorAnalysis;
  userInstructions: string;
  onChange: (data: CompetitorAnalysis) => void;
  onUserInstructionsChange: (val: string) => void;
  onNext: () => void;
  onBack: () => void;
}

const Step3Competitors: React.FC<Props> = ({ 
  mainKeyword, 
  data, 
  userInstructions,
  onChange, 
  onUserInstructionsChange,
  onNext, 
  onBack 
}) => {
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Initialize with 3 empty slots if empty
  useEffect(() => {
    if (data.competitors.length === 0) {
      const initialCompetitors = Array(3).fill(null).map((_, i) => ({
        id: Math.random().toString(36).substr(2, 9),
        name: `Đối thủ ${i + 1}`,
        content: ''
      }));
      onChange({ ...data, competitors: initialCompetitors });
      // Expand the first one by default
      setExpandedId(initialCompetitors[0].id);
    }
  }, []);

  const updateCompetitor = (id: string, field: keyof CompetitorContent, value: string) => {
    const updated = data.competitors.map(c => 
      c.id === id ? { ...c, [field]: value } : c
    );
    onChange({ ...data, competitors: updated });
  };

  const addCompetitor = () => {
    const newComp = {
      id: Math.random().toString(36).substr(2, 9),
      name: `Đối thủ ${data.competitors.length + 1}`,
      content: ''
    };
    onChange({ ...data, competitors: [...data.competitors, newComp] });
    setExpandedId(newComp.id);
  };

  const removeCompetitor = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (data.competitors.length <= 1) return; // Keep at least 1
    const updated = data.competitors.filter(c => c.id !== id);
    onChange({ ...data, competitors: updated });
  };

  const toggleExpand = (id: string) => {
    setExpandedId(expandedId === id ? null : id);
  };

  const validCompetitorsCount = data.competitors.filter(c => c.content.trim().length > 50).length;
  const hasUserInstructions = userInstructions.trim().length > 10;
  
  // Always allow proceed unless loading
  const canProceed = true;

  const handleAction = async () => {
    // Case 1: Has valid competitors -> Analyze first
    if (validCompetitorsCount > 0) {
        setLoading(true);
        try {
            const validCompetitors = data.competitors.filter(c => c.content.trim().length > 50);
            const insights = await analyzeCompetitors(validCompetitors, mainKeyword);
            onChange({ ...data, insights });
            onNext();
        } catch (error) {
            console.error(error);
            onChange({ ...data, insights: "Không thể phân tích, vui lòng thử lại hoặc bỏ qua." });
        } finally {
            setLoading(false);
        }
    } 
    // Case 2: Only User Instructions OR Nothing -> Skip Analysis, Go Next
    else {
        // If nothing is provided, clear old insights to ensure clean slate
        if (!hasUserInstructions && validCompetitorsCount === 0) {
            onChange({ ...data, insights: '' });
        } else if (hasUserInstructions) {
             onChange({ ...data, insights: '' });
        }
        onNext();
    }
  };

  return (
    <div className="space-y-6 animate-fade-in pb-8">
      {/* Header */}
      <div className="text-center space-y-2 mb-8">
        <h2 className="text-2xl font-bold text-gray-900">Chiến lược & Dữ liệu đầu vào</h2>
        <p className="text-gray-500 max-w-2xl mx-auto text-sm">
          Cung cấp dữ liệu để AI học hỏi. Bạn có thể kết hợp cả <span className="font-semibold text-indigo-600">Phân tích đối thủ</span> và <span className="font-semibold text-rose-600">Yêu cầu thủ công</span>, hoặc <span className="font-semibold text-gray-700">Bỏ qua</span> để AI tự sáng tạo.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* LEFT COLUMN: Competitors (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-gray-800 flex items-center gap-2 text-lg">
                    <div className="bg-indigo-100 p-1.5 rounded-lg text-indigo-600">
                        <Search size={20} />
                    </div>
                    Dữ liệu Đối thủ (Top Search)
                </h3>
                <span className="text-xs bg-indigo-50 text-indigo-700 px-2 py-1 rounded-full border border-indigo-100 font-medium">
                    {validCompetitorsCount} bài hợp lệ
                </span>
            </div>

            <div className="space-y-3">
                {data.competitors.map((comp, index) => {
                    const isValid = comp.content.length > 50;
                    return (
                        <div 
                            key={comp.id} 
                            className={`border rounded-xl bg-white transition-all duration-200 shadow-sm ${
                                expandedId === comp.id ? 'ring-2 ring-indigo-500/20 border-indigo-500' : 'border-gray-200 hover:border-indigo-300'
                            }`}
                        >
                            <div 
                                onClick={() => toggleExpand(comp.id)}
                                className="flex items-center justify-between p-4 cursor-pointer"
                            >
                                <div className="flex items-center gap-3 overflow-hidden flex-1">
                                    <div className={`p-2 rounded-full flex-shrink-0 transition-colors ${isValid ? 'bg-green-100 text-green-600' : 'bg-gray-100 text-gray-400'}`}>
                                        {isValid ? <CheckCircle2 size={18} /> : <FileText size={18} />}
                                    </div>
                                    <div className="flex flex-col min-w-0">
                                        <input 
                                            type="text"
                                            value={comp.name}
                                            onClick={(e) => e.stopPropagation()}
                                            onChange={(e) => updateCompetitor(comp.id, 'name', e.target.value)}
                                            className="font-medium text-gray-900 bg-transparent border-none focus:ring-0 p-0 hover:underline cursor-text text-sm truncate w-full"
                                            placeholder={`Đối thủ ${index + 1}`}
                                        />
                                        <span className="text-[11px] text-gray-500">
                                            {comp.content.length > 0 ? `${(comp.content.length).toLocaleString()} ký tự` : 'Chưa có nội dung'}
                                        </span>
                                    </div>
                                </div>
                                
                                <div className="flex items-center gap-2 pl-2">
                                    <button 
                                        onClick={(e) => removeCompetitor(comp.id, e)}
                                        className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition"
                                        title="Xóa đối thủ này"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                    {expandedId === comp.id ? <ChevronUp size={18} className="text-gray-400"/> : <ChevronDown size={18} className="text-gray-400"/>}
                                </div>
                            </div>
                            
                            {expandedId === comp.id && (
                                <div className="p-4 border-t border-gray-100 bg-gray-50/50 rounded-b-xl animate-fade-in">
                                    <textarea
                                        value={comp.content}
                                        onChange={(e) => updateCompetitor(comp.id, 'content', e.target.value)}
                                        placeholder="👉 Copy & Paste toàn bộ nội dung bài viết của đối thủ vào đây..."
                                        className="w-full h-40 p-3 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none resize-y bg-white"
                                        autoFocus
                                    />
                                    <p className="text-xs text-gray-500 mt-2 flex items-center gap-1">
                                        <AlertCircle size={12} />
                                        Mẹo: Copy càng nhiều đối thủ, AI càng hiểu rõ "Content Gap" và viết hay hơn.
                                    </p>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            <button
                onClick={addCompetitor}
                className="w-full py-3 border border-dashed border-gray-300 rounded-xl text-sm font-medium text-gray-500 hover:border-indigo-500 hover:text-indigo-600 hover:bg-indigo-50 transition flex items-center justify-center gap-2 group"
            >
                <Plus size={18} className="group-hover:scale-110 transition-transform"/> Thêm đối thủ khác
            </button>
        </div>

        {/* RIGHT COLUMN: User Instructions (5 cols) */}
        <div className="lg:col-span-5 h-full flex flex-col">
             <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-gray-800 flex items-center gap-2 text-lg">
                    <div className="bg-rose-100 p-1.5 rounded-lg text-rose-600">
                        <PenTool size={20} />
                    </div>
                    Brief / Chỉ đạo của bạn
                </h3>
                 {hasUserInstructions && (
                    <span className="text-xs bg-rose-50 text-rose-700 px-2 py-1 rounded-full border border-rose-100 font-medium">
                        Đã nhập yêu cầu
                    </span>
                 )}
            </div>

            <div className="flex-1 bg-gradient-to-br from-white to-rose-50/30 rounded-2xl border border-rose-100 shadow-sm flex flex-col relative overflow-hidden ring-1 ring-black/5">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-rose-400 to-orange-400"></div>
                
                <textarea
                    value={userInstructions}
                    onChange={(e) => onUserInstructionsChange(e.target.value)}
                    placeholder={`Nhập yêu cầu đặc biệt cho AI (nếu có)...\n\nVí dụ:\n- Tập trung vào phân khúc khách hàng cao cấp.\n- Nhấn mạnh vào công nghệ độc quyền X của công ty.\n- Giọng văn: Chuyên gia nhưng hài hước, dùng nhiều câu hỏi tu từ.\n- Bỏ qua các định nghĩa cơ bản.`}
                    className="w-full flex-1 min-h-[300px] lg:min-h-0 p-5 bg-transparent border-none text-sm focus:ring-0 outline-none resize-none text-gray-700 placeholder-gray-400"
                />
                
                <div className="p-3 bg-rose-50/50 border-t border-rose-100 flex items-start gap-2 text-xs text-rose-700">
                     <Bot size={14} className="mt-0.5 flex-shrink-0"/>
                     <span>Nếu không nhập gì, AI sẽ tự động nghiên cứu Intent và tối ưu theo tiêu chuẩn SEO tốt nhất.</span>
                </div>
            </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="mt-8 pt-6 border-t border-gray-200">
         <div className="flex flex-col md:flex-row items-center justify-between gap-4">
             <button 
                onClick={onBack} 
                className="text-gray-500 hover:text-gray-900 text-sm font-medium px-4 py-2 hover:bg-gray-100 rounded-lg transition"
             >
                Quay lại
             </button>

             <div className="flex flex-col items-end w-full md:w-auto">
                 <button
                    onClick={handleAction}
                    disabled={loading}
                    className={`
                        w-full md:w-auto px-8 py-3.5 rounded-xl font-bold shadow-lg flex items-center justify-center gap-3 transition-all transform hover:-translate-y-0.5
                        bg-gradient-to-r from-indigo-600 to-indigo-700 text-white hover:shadow-indigo-200
                        disabled:opacity-70 disabled:cursor-not-allowed
                    `}
                 >
                    {loading ? (
                        <>
                            <Loader2 className="animate-spin" size={20} /> Đang phân tích dữ liệu...
                        </>
                    ) : (
                        <>
                            {validCompetitorsCount > 0 ? (
                                <>
                                    <Zap size={20} className="fill-yellow-300 text-yellow-300" />
                                    Phân tích Đối thủ & Lập dàn ý
                                </>
                            ) : hasUserInstructions ? (
                                <>
                                    <PenTool size={20} />
                                    Tiếp tục với Brief của bạn
                                </>
                            ) : (
                                <>
                                    <ArrowRight size={20} />
                                    Tiếp tục (Bỏ qua bước này)
                                </>
                            )}
                        </>
                    )}
                 </button>
             </div>
         </div>
      </div>

      {/* Previous Insights Preview (if exists) */}
      {data.insights && (
        <div className="mx-auto mt-6 bg-green-50/80 p-5 rounded-xl border border-green-200 animate-slide-up">
            <h4 className="font-bold text-sm text-green-800 mb-2 flex items-center gap-2 uppercase tracking-wide">
              <CheckCircle2 size={16}/> Kết quả phân tích trước đó:
            </h4>
            <div className="text-sm text-gray-700 line-clamp-3 italic">
               "{data.insights}"
            </div>
        </div>
      )}
    </div>
  );
};

export default Step3Competitors;