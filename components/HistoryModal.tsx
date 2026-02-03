
import React, { useState, useEffect, useRef } from 'react';
import { SavedArticleRecord, ContentType } from '../types';
import { getSavedArticlesFromStorage, deleteArticleFromStorage, exportHistoryJSON, importHistoryJSON } from '../services/storageService';
import { X, Trash2, Copy, FileText, Calendar, Check, Download, Upload, Network, AlertCircle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onContinueFromPillar?: (pillar: SavedArticleRecord) => void;
}

const HistoryModal: React.FC<Props> = ({ isOpen, onClose, onContinueFromPillar }) => {
  const [articles, setArticles] = useState<SavedArticleRecord[]>([]);
  const [selectedArticle, setSelectedArticle] = useState<SavedArticleRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setArticles(getSavedArticlesFromStorage());
      setSelectedArticle(null);
    }
  }, [isOpen]);

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm("Bạn có chắc muốn xóa bài viết này khỏi lịch sử?")) {
      const updated = deleteArticleFromStorage(id);
      setArticles(updated);
      if (selectedArticle?.id === id) {
        setSelectedArticle(null);
      }
    }
  };

  const handleCopy = (content: string, id: string) => {
    navigator.clipboard.writeText(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleExport = () => {
    exportHistoryJSON();
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (importHistoryJSON(result)) {
        setArticles(getSavedArticlesFromStorage());
        alert("Nhập dữ liệu thành công!");
      } else {
        alert("File không đúng định dạng JSON lịch sử SEO Master.");
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const handleContinue = (article: SavedArticleRecord) => {
    if (onContinueFromPillar) {
      onContinueFromPillar(article);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl w-full max-w-6xl h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex justify-between items-center p-4 border-b border-gray-100">
          <div className="flex items-center gap-4">
            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
              <FileText className="text-indigo-600" />
              Lịch sử bài viết
            </h2>
            <div className="flex items-center gap-2">
                <button 
                  onClick={handleExport}
                  title="Xuất toàn bộ lịch sử ra file JSON"
                  className="p-2 text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                >
                  <Download size={20} />
                </button>
                <button 
                  onClick={handleImportClick}
                  title="Nhập lịch sử từ file JSON"
                  className="p-2 text-gray-500 hover:text-green-600 hover:bg-green-50 rounded-lg transition"
                >
                  <Upload size={20} />
                </button>
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleFileChange} 
                  accept=".json" 
                  className="hidden" 
                />
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition">
            <X size={24} className="text-gray-500" />
          </button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Sidebar List */}
          <div className={`${selectedArticle ? 'hidden md:block' : 'block'} w-full md:w-1/3 border-r border-gray-100 overflow-y-auto bg-gray-50`}>
            {articles.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-gray-400 p-6 text-center">
                <FileText size={48} className="mb-2 opacity-20" />
                <p>Chưa có bài viết nào được lưu.</p>
                <button 
                  onClick={handleImportClick}
                  className="mt-4 text-indigo-600 hover:underline text-sm font-medium flex items-center gap-1"
                >
                  <Upload size={14}/> Nhập file JSON có sẵn
                </button>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {articles.map((article) => (
                  <div
                    key={article.id}
                    onClick={() => setSelectedArticle(article)}
                    className={`p-4 cursor-pointer hover:bg-white transition group ${
                      selectedArticle?.id === article.id ? 'bg-white border-l-4 border-indigo-600 shadow-sm' : 'border-l-4 border-transparent'
                    }`}
                  >
                    <div className="flex justify-between items-start mb-1">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wide ${
                        article.type === ContentType.PILLAR ? 'bg-indigo-100 text-indigo-700' : 'bg-green-100 text-green-700'
                      }`}>
                        {article.type}
                      </span>
                      <button 
                        onClick={(e) => handleDelete(article.id, e)}
                        className="text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                    <h3 className="font-semibold text-gray-800 mb-1 line-clamp-2 leading-tight">
                      {article.keyword}
                    </h3>
                    <div className="flex items-center gap-2 text-xs text-gray-500 mt-2">
                      <Calendar size={12} />
                      {new Date(article.timestamp).toLocaleString('vi-VN')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Content Preview */}
          <div className={`${selectedArticle ? 'block' : 'hidden md:flex'} w-full md:w-2/3 flex flex-col bg-white`}>
            {selectedArticle ? (
              <>
                <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                  <div className="flex items-center gap-4">
                    <button onClick={() => setSelectedArticle(null)} className="md:hidden text-sm text-indigo-600 font-medium">
                      ← Quay lại
                    </button>
                    {selectedArticle.type === ContentType.PILLAR && (
                      <button 
                        onClick={() => handleContinue(selectedArticle)}
                        className="flex items-center gap-2 px-3 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-sm rounded-lg transition font-semibold"
                      >
                        <Network size={16} /> Phát triển Cluster cho bài này
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2 ml-auto">
                     <span className="text-xs text-gray-400 hidden sm:flex items-center mr-4">
                        {selectedArticle.content.length.toLocaleString()} ký tự
                     </span>
                    <button
                      onClick={() => handleCopy(selectedArticle.content, selectedArticle.id)}
                      className="flex items-center gap-2 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm rounded-lg transition shadow-sm"
                    >
                      {copiedId === selectedArticle.id ? <Check size={16} /> : <Copy size={16} />}
                      {copiedId === selectedArticle.id ? "Đã chép" : "Sao chép"}
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-8 prose prose-indigo max-w-none scroll-smooth">
                  <div className="bg-blue-50 border border-blue-100 p-3 rounded-lg mb-6 flex items-start gap-3 text-sm text-blue-800">
                    <AlertCircle size={18} className="flex-shrink-0 mt-0.5" />
                    <div>
                      <strong>Thông tin dự án:</strong> Bài viết cho <b>{selectedArticle.companyName}</b> trong ngách <i>{selectedArticle.niche}</i>.
                    </div>
                  </div>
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
                    {selectedArticle.content}
                  </ReactMarkdown>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-gray-400">
                <div className="bg-gray-50 p-6 rounded-full mb-4">
                    <FileText size={64} className="opacity-10"/>
                </div>
                <p>Chọn một bài viết để xem nội dung chi tiết hoặc tiếp tục phát triển.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default HistoryModal;
