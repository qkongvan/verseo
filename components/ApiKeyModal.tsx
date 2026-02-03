
import React, { useState, useEffect } from 'react';
import { X, Key, Info, Check, AlertTriangle } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  apiKeys: string[];
  onSave: (keys: string[]) => void;
}

const ApiKeyModal: React.FC<Props> = ({ isOpen, onClose, apiKeys, onSave }) => {
  const [keysInput, setKeysInput] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setKeysInput(apiKeys.join('\n'));
      setSaved(false);
    }
  }, [isOpen, apiKeys]);

  const handleSave = () => {
    const keys = keysInput
      .split('\n')
      .map(k => k.trim())
      .filter(k => k.length > 0);
    onSave(keys);
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 1500);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-[110] flex items-center justify-center p-4 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden animate-scale-in">
        <div className="flex justify-between items-center p-5 border-b border-gray-100 bg-gray-50/50">
          <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Key className="text-indigo-600" />
            Cấu hình Gemini API Keys
          </h2>
          <button onClick={onClose} className="p-2 hover:bg-gray-200 rounded-full transition">
            <X size={20} className="text-gray-500" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl flex items-start gap-3 text-sm text-blue-800">
            <Info size={18} className="flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold mb-1">Tại sao nên dùng nhiều Key?</p>
              <ul className="list-disc list-inside space-y-1 opacity-90">
                <li>Tự động xoay vòng để tránh vượt quá giới hạn Quota.</li>
                <li>Tối ưu tốc độ xử lý khi chạy nhiều bài viết Cluster.</li>
                <li>Hệ thống sẽ dùng lần lượt các Key trong danh sách.</li>
              </ul>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-bold text-gray-700">
              Nhập API Keys (Mỗi key 1 dòng):
            </label>
            <textarea
              value={keysInput}
              onChange={(e) => setKeysInput(e.target.value)}
              placeholder="Paste your API keys here..."
              className="w-full h-48 p-4 border border-gray-300 rounded-xl font-mono text-sm focus:ring-2 focus:ring-indigo-500 outline-none resize-none bg-gray-50"
            />
          </div>

          {apiKeys.length === 0 && !keysInput.trim() && (
            <div className="flex items-center gap-2 text-xs text-amber-600 bg-amber-50 p-3 rounded-lg border border-amber-100">
              <AlertTriangle size={14} />
              <span>Nếu không nhập Key nào, ứng dụng sẽ dùng Key mặc định của hệ thống.</span>
            </div>
          )}
        </div>

        <div className="p-5 border-t border-gray-100 bg-gray-50/50 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 transition"
          >
            Hủy bỏ
          </button>
          <button
            onClick={handleSave}
            disabled={saved}
            className={`px-6 py-2 rounded-lg font-bold text-white transition-all transform flex items-center gap-2 ${
              saved ? 'bg-green-600' : 'bg-indigo-600 hover:bg-indigo-700 shadow-md hover:shadow-indigo-200'
            }`}
          >
            {saved ? <Check size={18} /> : null}
            {saved ? "Đã lưu!" : "Lưu cấu hình"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ApiKeyModal;
