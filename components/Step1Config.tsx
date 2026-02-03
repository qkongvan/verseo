import React from 'react';
import { CompanyInfo } from '../types';
import { Briefcase, Phone, MessageSquare, User, Building2, ArrowRight, Info } from 'lucide-react';

interface Props {
  data: CompanyInfo;
  onChange: (data: CompanyInfo) => void;
  onNext: () => void;
}

// Reusable Input Component with Icons and Validation Styles
const FormInput = ({
  id,
  label,
  value,
  onChange,
  placeholder,
  icon: Icon,
  required = false,
  helperText,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  icon: React.ElementType;
  required?: boolean;
  helperText?: string;
}) => (
  <div className="space-y-1.5">
    <label 
      htmlFor={id} 
      className="block text-sm font-semibold text-gray-700 ml-1"
    >
      {label} {required && <span className="text-red-500" aria-hidden="true">*</span>}
    </label>
    <div className="relative group">
      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400 group-focus-within:text-indigo-600 transition-colors">
        <Icon size={18} />
      </div>
      <input
        type="text"
        id={id}
        required={required}
        aria-required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-10 pr-4 py-2.5 bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 hover:border-gray-400 transition-all shadow-sm"
      />
    </div>
    {helperText && <p className="text-xs text-gray-500 ml-1">{helperText}</p>}
  </div>
);

// Reusable Select Component
const FormSelect = ({
  id,
  label,
  value,
  onChange,
  options,
  icon: Icon,
  required = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  options: string[];
  icon: React.ElementType;
  required?: boolean;
}) => (
  <div className="space-y-1.5">
    <label 
      htmlFor={id} 
      className="block text-sm font-semibold text-gray-700 ml-1"
    >
      {label} {required && <span className="text-red-500" aria-hidden="true">*</span>}
    </label>
    <div className="relative group">
      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400 group-focus-within:text-indigo-600 transition-colors">
        <Icon size={18} />
      </div>
      <select
        id={id}
        required={required}
        aria-required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full pl-10 pr-10 py-2.5 bg-white border border-gray-300 rounded-lg text-gray-900 appearance-none focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 hover:border-gray-400 transition-all shadow-sm cursor-pointer"
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
      <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-gray-400">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </div>
    </div>
  </div>
);

const Step1Config: React.FC<Props> = ({ data, onChange, onNext }) => {
  const handleChange = (field: keyof CompanyInfo, value: string) => {
    onChange({ ...data, [field]: value });
  };

  const isFormValid = data.niche.trim().length > 0 && data.companyName.trim().length > 0;

  return (
    <div className="max-w-3xl mx-auto space-y-8 animate-fade-in py-4">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-indigo-100 text-indigo-600 mb-2">
           <Building2 size={24} />
        </div>
        <h2 className="text-3xl font-bold text-gray-900 tracking-tight">Cấu hình dự án SEO</h2>
        <p className="text-gray-500 max-w-lg mx-auto text-base">
          Thiết lập thông tin thương hiệu để bé thấu hiểu văn phong và đối tượng mục tiêu của bạn.
        </p>
      </div>

      <div className="bg-white rounded-2xl shadow-xl border border-gray-100 p-8">
        <form 
          className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6"
          onSubmit={(e) => { e.preventDefault(); if (isFormValid) onNext(); }}
        >
          {/* Company Name */}
          <div className="md:col-span-1">
             <FormInput
                id="companyName"
                label="Tên Công Ty / Thương Hiệu"
                value={data.companyName}
                onChange={(val) => handleChange('companyName', val)}
                placeholder="VD: VinHomes, Seoul Spa..."
                icon={Building2}
                required
                helperText="Tên thương hiệu sẽ được dùng để xưng hô."
             />
          </div>

          {/* Niche */}
          <div className="md:col-span-1">
             <FormInput
                id="niche"
                label="Lĩnh vực / Ngách"
                value={data.niche}
                onChange={(val) => handleChange('niche', val)}
                placeholder="VD: Bất động sản, Thẩm mỹ..."
                icon={Briefcase}
                required
                helperText="Giúp AI xác định từ khóa chuyên ngành."
             />
          </div>

          <div className="col-span-1 md:col-span-2 my-2 border-t border-gray-100"></div>

          {/* Tone */}
          <div className="md:col-span-1">
            <FormSelect
              id="tone"
              label="Giọng văn (Tone of Voice)"
              value={data.tone}
              onChange={(val) => handleChange('tone', val)}
              icon={MessageSquare}
              options={[
                "Chuyên gia, Tin cậy & Dễ hiểu",
                "Chuyên nghiệp, Phân tích & Chính luận",
                "Sáng tạo, Kể chuyện & Cá tính",
                "Thuyết phục, Thôi thúc & Truyền cảm hứng",
                "Thân thiện, Gần gũi & Chia sẻ"
              ]}
            />
          </div>

          {/* Pronouns */}
          <div className="md:col-span-1">
            <FormSelect
              id="pronouns"
              label="Cách xưng hô"
              value={data.pronouns}
              onChange={(val) => handleChange('pronouns', val)}
              icon={User}
              options={[
                "mình / các bạn",
                "tôi / bạn",
                "chúng tôi / quý khách",
                "chúng mình / cậu",
                "admin / mọi người"
              ]}
            />
          </div>

          {/* Contact Phone */}
          <div className="col-span-1 md:col-span-2">
             <FormInput
                id="contactPhone"
                label="Thông tin liên hệ (CTA)"
                value={data.contactPhone}
                onChange={(val) => handleChange('contactPhone', val)}
                placeholder="Số điện thoại hoặc Email liên hệ..."
                icon={Phone}
                helperText="Thông tin này sẽ được chèn vào phần kết bài (Call To Action)."
             />
          </div>
        </form>

        <div className="mt-8 flex items-center justify-between pt-6 border-t border-gray-100">
           <div className="flex items-center gap-2 text-sm text-gray-500 bg-gray-50 px-3 py-2 rounded-lg border border-gray-200">
              <Info size={16} className="text-indigo-500" />
              <span>Các thông tin này sẽ được lưu cho toàn bộ dự án.</span>
           </div>

           <button
            onClick={onNext}
            disabled={!isFormValid}
            className={`
              flex items-center gap-2 px-8 py-3 rounded-xl font-semibold text-white transition-all transform duration-200 shadow-lg hover:shadow-indigo-200
              ${isFormValid 
                ? 'bg-indigo-600 hover:bg-indigo-700 hover:-translate-y-0.5' 
                : 'bg-gray-300 cursor-not-allowed opacity-70'}
            `}
          >
            Tiếp tục
            <ArrowRight size={20} />
          </button>
        </div>
      </div>
    </div>
  );
};

export default Step1Config;