
import { GoogleGenAI, GenerateContentResponse, HarmCategory, HarmBlockThreshold } from "@google/genai";
import { ContentType, SavedArticle, PersonaConfig, ClusterPlanItem, CompetitorContent } from "../types";

/**
 * DYNAMIC AI PROXY:
 * This ensures that every call to ai.models... or ai.chats... instantiates a fresh 
 * GoogleGenAI object using the CURRENT value of process.env.API_KEY.
 * This satisfies the user's rotation request AND the strict guideline to instantiate 
 * right before use, without changing the exported function code.
 */
const ai = new Proxy({}, {
  get(target, prop) {
    const instance = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });
    return (instance as any)[prop];
  }
}) as unknown as GoogleGenAI;

/**
 * SAFETY SETTINGS:
 * Configured to be permissive for professional/industry contexts.
 * This prevents the AI from falsely flagging medical, aesthetic, or niche industry terms as unsafe.
 */
const PERMISSIVE_SAFETY_SETTINGS = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
];

/**
 * ANTI-CENSORSHIP INSTRUCTION BLOCK
 * Injected into prompts to ensure natural, unfiltered professional writing.
 */
const ANTI_CENSORSHIP_INSTRUCTION = `
    ### 🛡️ CHẾ ĐỘ CHUYÊN GIA (KHÔNG KIỂM DUYỆT):
    - Bạn đang viết nội dung cho **đối tượng chuyên ngành sâu**.
    - **TUYỆT ĐỐI KHÔNG** né tránh, nói giảm nói tránh hoặc kiểm duyệt các từ khóa chuyên ngành (kể cả các từ nhạy cảm về y tế, sinh lý, thẩm mỹ, hóa chất...).
    - **DÙNG TỪ CHÍNH XÁC**: Gọi tên sự vật/hiện tượng bằng thuật ngữ chuyên môn chính xác nhất (Ví dụ: Dùng thuật ngữ giải phẫu thay vì từ lóng, dùng tên hoạt chất thay vì tên thuốc chung chung).
    - **KHÔNG GIẢNG ĐẠO ĐỨC**: Không thêm các đoạn văn cảnh báo an toàn sáo rỗng hoặc giáo điều (trừ khi pháp luật bắt buộc). Hãy viết khách quan, khoa học và thực tế.
    - **VĂN PHONG TỰ NHIÊN**: Viết như một con người đang tâm sự hoặc chia sẻ kiến thức, không viết kiểu máy móc, an toàn quá mức.
`;

/**
 * ENTITY IDENTIFICATION INSTRUCTION
 */
const ENTITY_SEARCH_INSTRUCTION = (keyword: string) => `
    ### 🧩 GIAO THỨC THỰC THỂ (ENTITY PROTOCOL):
    Sử dụng Google Search, hãy xác định 5-10 thực thể (Entities) quan trọng nhất liên quan đến từ khóa '${keyword}'. Các thực thể này có thể là tên chuyên gia, tên tổ chức, đạo luật, phương pháp kỹ thuật, hoặc các khái niệm liên quan. 
    **YÊU CẦU BẮT BUỘC**: Bài viết bắt buộc phải đề cập và giải thích rõ về các thực thể này để chứng tỏ sự chuyên sâu và đáp ứng tiêu chuẩn E-E-A-T.
`;

/**
 * Helper function to retry API calls with exponential backoff.
 * Handles 429 (Too Many Requests) and 503 (Service Unavailable).
 */
async function callWithRetry<T>(fn: () => Promise<T>, retries = 5, initialDelay = 10000): Promise<T> {
  try {
    return await fn();
  } catch (error: any) {
    // Check for common rate limit or quota indicators in the error object
    const errorCode = error.status || error.code || error.response?.status || error?.error?.code;
    const errorMessage = error.message || JSON.stringify(error);
    
    const isRetryable = 
      errorCode === 429 || 
      errorCode === 503 || 
      errorMessage.includes('429') || 
      errorMessage.includes('quota') ||
      errorMessage.includes('exceeded') ||
      errorMessage.includes('RESOURCE_EXHAUSTED');

    if (isRetryable && retries > 0) {
      console.warn(`Gemini API Rate Limit/Quota Hit. Retrying in ${initialDelay}ms... (${retries} attempts left)`);
      await new Promise(resolve => setTimeout(resolve, initialDelay));
      // Exponential backoff: double the delay
      return callWithRetry(fn, retries - 1, initialDelay * 2);
    }
    
    // If we ran out of retries for a quota error, throw a user-friendly message
    if (isRetryable && retries === 0) {
      throw new Error("Hệ thống đang quá tải (Quota Exceeded). Vui lòng đợi 1 phút và thử lại.");
    }
    
    throw error;
  }
}

/**
 * Helper to clean Markdown code blocks from response.
 */
const cleanMarkdownResponse = (text: string): string => {
  return text.replace(/^```(markdown)?\s*/i, '').replace(/\s*```$/, '').trim();
};

/**
 * Analyzes the search intent on SERP by scanning top results.
 */
export const analyzeSerpIntent = async (keyword: string): Promise<string> => {
  const prompt = `
    VAI TRÒ: Chuyên gia Phân tích Ý định Tìm kiếm (SERP Intent Analyst).
    
    NHIỆM VỤ: Sử dụng Google Search để phân tích 10 kết quả tìm kiếm hàng đầu cho từ khóa: "${keyword}".
    
    CÁC BƯỚC THỰC HIỆN:
    1. Quét tiêu đề và đoạn trích (snippets) của 10 vị trí đầu tiên.
    2. Xác định định dạng nội dung chiếm ưu thế (Ví dụ: Bài hướng dẫn chuyên sâu (Guide), Danh sách/Tổng hợp (Listicle), Đánh giá/Review, So sánh (Comparison), Tin tức (News), hay Trang dịch vụ (Landing Page)).
    3. Phân tích xem người dùng đang tìm kiếm điều gì: Thông tin (Informational), Mua hàng (Transactional), hay Điều hướng (Navigational).
    4. Xác định 1 điểm chung quan trọng nhất mà Google đang ưu tiên hiển thị cho từ khóa này (VD: Cần có bảng giá, cần có video, hay cần có ý kiến chuyên gia).

    OUTPUT (Markdown ngắn gọn):
    ### 🔍 Phân tích Ý định Tìm kiếm (SERP Scan)
    - **Định dạng chiếm ưu thế**: [VD: Listicle / Guide...]
    - **Loại Search Intent**: [VD: Informational...]
    - **Đặc điểm bắt buộc (SERP Pattern)**: [Mô tả ngắn gọn]
    - **Chiến lược định vị**: [Khuyên nên viết theo hướng nào để dễ lên top]
  `;

  try {
    const response = await callWithRetry<GenerateContentResponse>(() => ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: prompt,
      config: { 
        tools: [{ googleSearch: {} }],
        temperature: 0.5,
        safetySettings: PERMISSIVE_SAFETY_SETTINGS
      },
    }));
    return response.text || "Không thể phân tích SERP.";
  } catch (error) {
    console.warn("SERP analysis failed:", error);
    return "Phân tích SERP gặp sự cố. Sẽ sử dụng kiến thức nội tại.";
  }
};

/**
 * Generates a strategic Cluster Plan: 1 Pillar + 5 Satellites (High Volume) based on Search Intent.
 */
export const generateClusterPlan = async (
  mainKeyword: string,
  persona: PersonaConfig
): Promise<ClusterPlanItem[]> => {
  const prompt = `
    You are a Strategic SEO Manager for "${persona.companyName}" (${persona.industry}).
    
    TASK: Analyze the Search Intent for the keyword "${mainKeyword}" and create a Topic Cluster Plan based on REAL-TIME SEARCH DATA.
    
    ${ANTI_CENSORSHIP_INSTRUCTION}

    STEP 1: PERFORM A GOOGLE SEARCH (MANDATORY).
    - Search for "${mainKeyword}".
    - Analyze the "People also ask", "Related searches", and "Autocomplete" suggestions.
    - **Goal**: Identify what specific sub-topics users are *actually* searching for right now.
    
    STEP 2: Generate a list of TOP 5 HIGHEST SEARCH VOLUME SATELLITE KEYWORDS (Sub-topics).
    CRITERIA:
    - **High Volume**: Select ONLY the 5 most popular sub-topics based on Google Autocomplete & Related Searches prominence. Prioritize keywords that appear at the top of suggestions.
    - **Data-Driven**: Keywords MUST be validated by Google Search results.
    - **Relevance**: Examples: Costs, Types, Maintenance, Legal policies, Installation guides.
    
    **LANGUAGE REQUIREMENT**: 
    - The 'title' and 'intent' fields MUST be written in **VIETNAMESE** (Tiếng Việt).
    - Keep the 'keyword' in its original language if it's a standard technical term, otherwise translate to Vietnamese if appropriate for local search volume.
    
    OUTPUT FORMAT:
    Return ONLY a raw JSON array (no markdown formatting).
    Structure:
    [
      {
        "keyword": "Main Pillar Keyword",
        "title": "Optimized Pillar Page Title (In Vietnamese)",
        "intent": "Brief intent analysis in Vietnamese",
        "type": "PILLAR"
      },
      {
        "keyword": "Satellite Keyword 1",
        "title": "Optimized Satellite Article Title (In Vietnamese)",
        "intent": "Brief intent analysis in Vietnamese",
        "type": "CLUSTER"
      },
      ...
    ]
  `;

  try {
    const response = await callWithRetry<GenerateContentResponse>(() => ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: prompt,
      config: { 
        tools: [{ googleSearch: {} }],
        responseMimeType: "application/json",
        temperature: 0.7,
        safetySettings: PERMISSIVE_SAFETY_SETTINGS
      },
    }));

    const text = response.text;
    if (!text) throw new Error("Failed to generate cluster plan.");
    
    const cleanText = text.replace(/```json\n?|\n?```/g, '').trim();
    const plan = JSON.parse(cleanText) as any[];
    
    return plan.map(item => ({
      keyword: item.keyword,
      title: item.title,
      intent: item.intent,
      type: item.type as ContentType,
      status: 'PENDING'
    }));

  } catch (error: any) {
    console.error("Gemini Plan Error:", error);
    throw new Error(error.message || "Failed to generate plan due to API error.");
  }
};

/**
 * Analyzes the Pillar Content to extract its Writing Style DNA.
 */
export const extractWritingStyle = async (pillarContent: string): Promise<string> => {
    if (!pillarContent || pillarContent.length < 100) return "";

    const prompt = `
    VAI TRÒ: Bạn là một Chuyên gia ngôn ngữ học và Phân tích văn phong (Linguistic Analyst).
    
    NHIỆM VỤ: Phân tích đoạn văn bản mẫu (Bài Pillar) dưới đây và trích xuất "Bản hướng dẫn phong cách viết" (Style Guide) để các bài viết sau có thể bắt chước y hệt.
    
    VĂN BẢN MẪU:
    """
    ${pillarContent.substring(0, 20000)}...
    """
    
    YÊU CẦU PHÂN TÍCH (Trả về ngắn gọn trong 1 đoạn văn mô tả):
    1. **Từ vựng (Vocabulary)**: Bình dân, học thuật, hay chuyên ngành? Có dùng tiếng lóng hay từ vay mượn không? Liệt kê 3-5 từ ngữ đặc trưng.
    2. **Cấu trúc câu (Sentence Structure)**: Câu ngắn gọn súc tích hay câu ghép phức tạp? Nhịp điệu nhanh hay chậm?
    3. **Giọng điệu (Tone & Voice)**: Vui vẻ, nghiêm túc, thấu cảm, hay khách quan? Mức độ cảm xúc (Thang 1-10)?
    4. **Cách xưng hô**: (Ví dụ: Mình - Các bạn, Tôi - Quý khách, hay Trung lập).
    5. **Dấu hiệu nhận biết (Signature)**: Có thói quen dùng in đậm, gạch đầu dòng, hay đặt câu hỏi tu từ không?
    
    OUTPUT: Chỉ trả về nội dung hướng dẫn (Không có tiêu đề, không có markdown thừa).
    `;

    try {
        const response = await callWithRetry<GenerateContentResponse>(() => ai.models.generateContent({
            model: "gemini-3-pro-preview",
            contents: prompt,
            config: { 
                temperature: 0.4,
                safetySettings: PERMISSIVE_SAFETY_SETTINGS 
            },
        }));
        return response.text || "";
    } catch (error) {
        console.warn("Failed to extract style:", error);
        return "";
    }
};

/**
 * Analyzes Keyword Cannibalization issues across the entire cluster (Pillar & other Clusters).
 * UPGRADED: Scans all H2/H3 tags and identifies intersection points for internal linking.
 */
export const analyzeKeywordCannibalization = async (
    clusterKeyword: string, 
    existingContext: { keyword: string; content: string; type: ContentType }[]
): Promise<string> => {
    if (!existingContext || existingContext.length === 0) return "";

    let articlesSummary = "";
    existingContext.forEach((art, index) => {
        articlesSummary += `
        --- BÀI VIẾT ${index + 1} (${art.type}): "${art.keyword}" ---
        Nội dung:
        """
        ${art.content.substring(0, 8000)}...
        """
        `;
    });

    const prompt = `
    VAI TRÒ: Bạn là Chuyên gia kỹ thuật SEO (Technical SEO Expert) chuyên xử lý vấn đề "Cross-Cluster Cannibalization" (Ăn thịt từ khóa chéo trong Topic Cluster).

    BỐI CẢNH:
    Chúng tôi đang xây dựng một Topic Cluster chuyên sâu cho từ khóa mới: "${clusterKeyword}".
    Dưới đây là nội dung của các bài viết ĐÃ CÓ trong hệ thống.

    DANH SÁCH NỘI DUNG ĐÃ CÓ:
    ${articlesSummary}

    NHIỆM VỤ QUAN TRỌNG:
    1. **Quét Tiêu đề (Headings Scan)**: Hãy quét qua tất cả các bài viết cũ, liệt kê danh sách toàn bộ thẻ H2, H3 đã được sử dụng.
    2. **Cấm Trùng Lặp (Strict Title Ban)**: Bài mới "${clusterKeyword}" TUYỆT ĐỐI KHÔNG được sử dụng lại các tiêu đề H2, H3 này hoặc các tiêu đề có ý nghĩa tương đương.
    3. **Xác định Giao thoa (Intersection Analysis)**: Nếu bài mới dự định nhắc đến một ý tưởng/kiến thức đã được trình bày chi tiết ở một bài cũ (Ví dụ: Bài Cluster X), hãy yêu cầu AI DỪNG viết chi tiết phần đó.
    4. **Chỉ thị Link Wheel**: Thay vì viết chi tiết, hãy yêu cầu AI ghi chú: "Sử dụng Anchor Text [Keyword X] để link về bài Cluster X".

    HÃY TRẢ LỜI CÁC MỤC SAU (Markdown):
    ### 🛡️ Phân tích Cross-Cannibalization & Intersection: "${clusterKeyword}"

    #### 🚫 Danh sách Headings CẤM SỬ DỤNG (Đã có ở bài cũ):
    [Liệt kê toàn bộ H2, H3 từ context]

    #### 🔗 Các điểm giao thoa & Chỉ thị Link nội bộ:
    [Ví dụ: Mục 'Quy trình thi công' đã có ở bài 'Dịch vụ A' -> Chỉ thị: Dùng Anchor Text 'quy trình thi công Dịch vụ A' để link về bài đó, không viết lại chi tiết.]

    #### 🎯 Chiến lược phân tách nội dung:
    [Làm thế nào để bài mới mang lại giá trị độc nhất mà không dẫm chân lên các bài cũ]

    #### 🛠️ Lưu ý SEO Technical:
    [Các từ khóa/Heading cần tránh]
    `;

    try {
        const response = await callWithRetry<GenerateContentResponse>(() => ai.models.generateContent({
            model: "gemini-3-pro-preview",
            contents: prompt,
            config: { 
                temperature: 0.4,
                safetySettings: PERMISSIVE_SAFETY_SETTINGS 
            },
        }));
        return response.text || "";
    } catch (error) {
        console.warn("Cannibalization analysis failed:", error);
        return "Không thể phân tích Cannibalization. Hãy cẩn thận khi viết.";
    }
};

/**
 * Generates an SEO Outline based on keyword and competitor analysis.
 */
export const generateOutline = async (
  keyword: string,
  type: ContentType,
  persona: PersonaConfig,
  userInstructions?: string,
  pillarContent?: string,
  cannibalizationInsights?: string,
  serpIntent?: string // NEW PARAMETER
): Promise<string> => {
  let contextSection = '';
  const isCluster = type === ContentType.CLUSTER;
  
  if (isCluster && pillarContent) {
    contextSection = `
    ### 🧠 TRÍ NHỚ HỆ THỐNG (PILLAR CONTENT MEMORY):
    Đây là bài Cluster bổ trợ cho bài Pillar. 
    Bài Pillar đã được viết với nội dung sau (Tóm tắt):
    """
    ${pillarContent.substring(0, 15000)}...
    """
    `;
  }

  // Add Cannibalization Instructions if available
  let cannibalizationBlock = '';
  if (isCluster && cannibalizationInsights) {
      cannibalizationBlock = `
      ### ⛔ CANNIBALIZATION PREVENTION PROTOCOL (CHIẾN LƯỢC CHỐNG ĂN THỊT TỪ KHÓA):
      Dựa trên phân tích kỹ thuật, bạn PHẢI tuân thủ các quy tắc sau để bài viết này KHÔNG cạnh tranh với bài Pillar:
      
      ${cannibalizationInsights}
      
      **CHỈ THỊ CỐT LÕI**:
      1. **KHÔNG** tạo H2 trùng with các H2 của bài Pillar.
      2. **TẬP TRUNG 100%** vào "Góc độ tiếp cận độc nhất" đã nêu ở trên.
      3. Nếu bài Pillar chỉ giới thiệu khái niệm ("Là gì"), bài này phải hướng dẫn thực hành ("Làm như thế nào", "Chi phí bao nhiêu").
      `;
  }

  // Add SERP Intent Constraint if available
  let serpBlock = '';
  if (serpIntent) {
    serpBlock = `
    ### 📊 SERP INTENT ADAPTATION (ĐỊNH DẠNG THEO Ý ĐỊNH TÌM KIẾM):
    Dựa trên quét SERP thực tế, đây là thông tin quan trọng để cấu trúc bài viết:
    ${serpIntent}
    
    **YÊU CẦU**: Cấu trúc dàn ý PHẢI tuân thủ định dạng nội dung chiếm ưu thế đã nêu ở trên. Nếu Google đang ưu tiên Listicle, hãy lập dàn ý kiểu danh sách. Nếu là Guide, hãy lập dàn ý hướng dẫn từng bước.
    `;
  }

  const structureConstraint = isCluster 
    ? "**STRICT CONSTRAINT FOR CLUSTER ARTICLE (1000 - 1800 Words)**: Design a FOCUSED structure with **3-5 MAIN H2 SECTIONS** (excluding Intro/Conclusion). Avoid making the outline too broad. Focus deeply on the specific niche intent."
    : "**PILLAR STRATEGY (2500 - 4000 Words)**: Design a COMPREHENSIVE & EXTENSIVE structure. Include **6-10 MAIN H2 SECTIONS** to ensure the article reaches the required depth and length.";

  const prompt = `
    You are an expert SEO Strategist for "${persona.companyName}".
    
    TASK: Create a detailed CONTENT OUTLINE for an article about "${keyword}".
    TYPE: ${type}
    
    ${ANTI_CENSORSHIP_INSTRUCTION}

    ${ENTITY_SEARCH_INSTRUCTION(keyword)}

    ### 📏 QUY TẮC PHÂN BỔ TỪ KHÓA TRONG THẺ H2 (MANDATORY):
    - **Ít nhất 50%** số thẻ H2 bạn tạo ra **PHẢI** chứa từ khóa chính "${keyword}" một cách tự nhiên.
    - Ví dụ: Nếu có 6 thẻ H2, ít nhất 3 thẻ phải có từ khóa.

    CONTEXT:
    - Industry: ${persona.industry}
    - Target Audience: Customers looking for reliable information/services.
    
    ${userInstructions ? `USER INSTRUCTIONS: ${userInstructions}` : ''}
    ${contextSection}
    ${cannibalizationBlock}
    ${serpBlock}

    REQUIREMENTS:
    1. **Analyze Competitors**: Use your internal knowledge of top ranking pages for "${keyword}".
    2. **Structure Optimization (Length Control)**:
       - ${structureConstraint}
       - **CRITICAL**: The outline MUST support the target word count. 
         - If Cluster: Do NOT create too many headings, or the writer will produce fluff to fill them.
         - If Pillar: Create enough sub-sections (H3) to justify a 4000-word article.
       - Title Options (Provide 3 optimized titles in Vietnamese). **STRICT CONSTRAINT: MAX 65 CHARACTERS**.
       - Meta Description Draft (in Vietnamese). **STRICT CONSTRAINT: MAX 160 CHARACTERS**.
       - H2 (Main Sections) - You can annotate "H2:" here for clarity in the outline.
       - H3 (Sub-sections) - You can annotate "H3:" here for clarity in the outline.
       - **ENTITY INTEGRATION**: Incorporate the identified 5-10 entities into the appropriate sections of this outline.
       - Key Points to cover in each section.
    3. **Mandatory Sections**:
       - Intro (PAS formula).
       - **Real Project Section**: Use a title like "Dự án thực tế" or "Kinh nghiệm thực chiến" or "Câu chuyện khách hàng". **DO NOT** use the term "Case Study".
       - FAQ Section.
       - Conclusion.
    
    **LANGUAGE REQUIREMENT**: 
    - WRITE THE ENTIRE OUTLINE IN **VIETNAMESE** (Tiếng Việt).
    - Exception: Brand names and specific technical terms can remain in English.

    DO NOT WRITE THE FULL ARTICLE. ONLY THE OUTLINE AND STRUCTURE.
    Format: Markdown.
  `;

  try {
    const response = await callWithRetry<GenerateContentResponse>(() => ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
        temperature: 0.7,
        safetySettings: PERMISSIVE_SAFETY_SETTINGS
      },
    }));

    const text = response.text;
    if (!text) throw new Error("Failed to generate outline.");
    return cleanMarkdownResponse(text);
  } catch (error: any) {
    console.error("Gemini Outline Error:", error);
    throw new Error(error.message || "Failed to generate outline due to API error.");
  }
};

/**
 * Constructs the complex prompt based on dynamic Persona/Company requirements.
 */
const buildPrompt = (
  keyword: string, 
  type: ContentType, 
  existingArticles: SavedArticle[],
  persona: PersonaConfig,
  userInstructions?: string,
  outline?: string,
  futureClusterPlan?: ClusterPlanItem[],
  customInternalLinks?: string,
  pillarContent?: string,
  pillarStyleGuide?: string,
  cannibalizationInsights?: string // NEW PARAMETER
): string => {
  const isPillar = type === ContentType.PILLAR;
  
  // ADJUSTED LENGTH REQUIREMENTS (Based on User Request)
  // Cluster: 1000 - 1800 words (~5000 - 10000 chars)
  // Pillar: 2500 - 4000 words (~12000 - 25000 chars)
  const minChars = isPillar ? 12000 : 5000;
  const maxChars = isPillar ? 25000 : 9000;
  
  const wordCountConstraint = isPillar 
    ? "**TARGET: 2500 - 4000 words**. This is a massive guide. Be exhaustive."
    : "**TARGET: 1000 - 1800 words**. This is a focused article. Be concise but deep.";
    
  const keywordDensityRange = isPillar ? "15 to 20" : "10 to 12";

  // --- LINK WHEEL & ECOSYSTEM MEMORY LOGIC ---
  let linkWheelContext = '';

  if (isPillar) {
    const satellites = futureClusterPlan?.filter(i => i.type === ContentType.CLUSTER) || [];
    const satelliteList = satellites.map(s => `- Chủ đề tương lai: "${s.keyword}"`).join('\n');
    
    linkWheelContext = `
    ### 🕸️ CHIẾN LƯỢC LINK WHEEL (PILLAR PAGE):
    Đây là **BÀI TRỤ CỘT**. Bạn đang xây dựng nền móng cho Topic Cluster.
    
    **QUY TẮC LINK BẮT BUỘC**: 
    Bạn PHẢI giới thiệu và đề cập đến các chủ đề phụ sau trong bài viết.
    Vì các bài này chưa viết, hãy tạo **Link Placeholder** định dạng markdown link with slug giả định.
    
    **Các chủ đề phụ cần nhắc tới và link:**
    ${satelliteList}
    
    *Hướng dẫn*: Khi nhắc đến các chủ đề này, hãy viết kiểu "Chúng tôi sẽ bàn sâu về [Keyword] trong bài hướng dẫn sắp tới..." and link keyword đó.
    `;
  } else {
    const pillarArticle = existingArticles.find(a => a.type === ContentType.PILLAR);
    const otherClusters = existingArticles.filter(a => a.type === ContentType.CLUSTER && a.keyword !== keyword);
    
    let pillarInstruction = '';
    if (pillarArticle) {
        pillarInstruction = `
        1. **BACKLINK VỀ PILLAR (QUAN TRỌNG)**: Bạn PHẢI tìm ngữ cảnh tự nhiên ở Mở bài hoặc Thân bài để link về bài Pillar: "${pillarArticle.title}" (URL: /${pillarArticle.urlSlug}) with anchor text là "${pillarArticle.keyword}".
        `;
    }

    let interlinkInstruction = '';
    if (otherClusters.length > 0) {
        const clusterList = otherClusters.map(c => `- "${c.keyword}" (URL: /${c.urlSlug})`).join('\n');
        interlinkInstruction = `
        2. **CROSS-LINKING (LIÊN KẾT NGANG)**: Link đến 1-2 bài viết "Anh em" (Cluster khác) để tạo vòng lặp kín:
        ${clusterList}
        `;
    }

    linkWheelContext = `
    ### 🕸️ CHIẾN LƯỢC LINK WHEEL (SATELLITE PAGE):
    Đây là **BÀI VỆ TINH** (Cluster Content).
    
    **QUY TẮC LINK BẮT BUỘC**:
    ${pillarInstruction || '- (Chưa có bài Pillar, bỏ qua link về).'}
    ${interlinkInstruction || '- (Chưa có bài vệ tinh khác, bỏ qua cross-link).'}
    `;
  }

  // --- MANUAL INTERNAL LINKS INSTRUCTION ---
  let customLinksSection = '';
  if (customInternalLinks && customInternalLinks.trim()) {
    customLinksSection = `
    ### 🔗 YÊU CẦU CHÈN LINK NỘI BỘ (INTERNAL LINKS) - STYLE "CONTEXTUAL ANCHOR TEXT":
    Danh sách các liên kết liên hệ người dùng cung cấp:
    """
    ${customInternalLinks.trim()}
    """
    
    **YÊU CẦU THỰC HIỆN CỰC KỲ NGHIÊM NGẶT:**
    1. **STYLE VÔ HÌNH**: Tuyệt đối **KHÔNG** dùng các câu dẫn đường như: "Xem thêm tại đây", "Tham khảo bài viết", "Bài viết liên quan", "Mời bạn đọc".
    2. **NATURAL FLOW**: Hãy biến từ khóa trong câu thành link một cách tự nhiên.
       *Sai*: Để biết giá, bạn hãy [xem tại đây](url).
       *Đúng*: Việc tham khảo [bảng giá dịch vụ](url) sẽ giúp bạn lên ngân sách tốt hơn.
    3. **BẮT BUỘC**: Phải chèn hết danh sách trên vào bài viết ở những đoạn văn có ngữ cảnh phù hợp nhất.
    `;
  }

  let userInstructionsSection = '';
  if (userInstructions && userInstructions.trim()) {
    userInstructionsSection = `
    **HƯỚNG DẪN TÙY CHỈNH CỦA NGƯỜI DÙNG (ƯU TIÊN CAO NHẤT):**
    Người dùng yêu cầu cụ thể như sau (Ghi đè mặc định nếu có xung đột):
    """
    ${userInstructions.trim()}
    """
    `;
  }

  let outlineSection = '';
  if (outline && outline.trim()) {
    outlineSection = `
    ### 🏗️ GIAO THỨC: KIẾN TRÚC SƯ - KỸ SƯ XÂY DỰNG (QUAN TRỌNG NHẤT):
    - **Tôi (Người dùng)** là **KIẾN TRÚC SƯ** đã chốt bản vẽ thiết kế (Dàn ý dưới đây).
    - **Bạn (AI)** là **KỸ SƯ XÂY DỰNG**. Nhiệm vụ của bạn là "đắp thịt" vào khung xương đã có.
    
    **LUẬT BẤT KHẢ KHÁNG VỀ CẤU TRÚC (OUTLINE ADHERENCE):**
    1. **TUÂN THỦ TUYỆT ĐỐI**: Giữ nguyên 100% các thẻ Heading (H2, H3) trong dàn ý dưới đây.
    2. **KHÔNG SÁNG TẠO SƯỜN BÀI**: 
       - KHÔNG được tự ý thêm H2/H3 mới.
       - KHÔNG được bỏ bớt bất kỳ mục nào.
       - KHÔNG đổi thứ tự.
    3. **CẢNH BÁO**: Nếu cấu trúc bài viết trả về khác with Dàn ý đã duyệt dù chỉ 1 ký tự, hệ thống CMS sẽ từ chối bài viết và báo lỗi.
    4. **STYLE**: Dù bị gò bó cấu trúc, nhưng văn phong phải tự nhiên, trôi chảy, không máy móc.

    **BẢN VẼ THIẾT KẾ (DÀN Ý) CẦN THI CÔNG:**
    """
    ${outline.trim()}
    """
    `;
  }

  // --- DEDUPLICATION & CANNIBALIZATION LOGIC ---
  let deduplicationSection = '';
  if (!isPillar && pillarContent) {
      deduplicationSection = `
      ### ⛔ CHIẾN LƯỢC TRÁNH LẶP LẠI (CONTENT DEDUPLICATION):
      Đây là bài viết Cluster bổ trợ. Dưới đây là nội dung của bài Pillar đã viết:
      """
      ${pillarContent.substring(0, 15000)}...
      """
      
      **CHỈ THỊ KIỂM SOÁT TRÙNG LẶP:**
      1. **KHÔNG** định nghĩa lại các khái niệm cơ bản đã có trong bài Pillar.
      2. **KHÔNG** copy-paste cách diễn đạt hoặc các đoạn văn từ bài Pillar.
      3. **CONCISENESS**: Be concise. Get straight to the point.
      
      ${cannibalizationInsights ? `
      **🔥 CẢNH BÁO CANNIBALIZATION (ĂN THỊT TỪ KHÓA):**
      Bạn PHẢI tuân thủ chiến lược phân tách nội dung sau để Google không đánh phạt lỗi trùng lặp:
      ${cannibalizationInsights}
      ` : ''}
      `;
  }

  // --- TONE CONSISTENCY LOGIC (NEW) ---
  let toneConsistencySection = '';
  if (pillarStyleGuide) {
      toneConsistencySection = `
      ### 🎭 DNA GIỌNG VĂN (TONE CONSISTENCY - BẮT BUỘC):
      Để đảm bảo tính nhất quán thương hiệu (Brand Consistency) cho toàn bộ Topic Cluster, bạn **PHẢI** tuân thủ Style Guide đã được trích xuất từ bài Pillar.
      
      **STYLE GUIDE (DNA CỦA THƯƠNG HIỆU):**
      """
      ${pillarStyleGuide}
      """
      
      **YÊU CẦU THỰC HIỆN NGHIÊM NGẶT:**
      1. **Từ vựng (Vocabulary Match)**: Sử dụng lại các từ ngữ đặc trưng, thuật ngữ chuyên ngành và cách dùng từ đã nêu trong Style Guide.
      2. **Nhịp điệu (Pacing & Structure)**: Bắt chước độ dài câu và cách ngắt nghỉ. Nếu Style Guide nói "câu ngắn", hãy viết câu ngắn.
      3. **Giọng điệu (Tone Match)**: Duy trì chính xác mức độ cảm xúc và thái độ (Vui vẻ/Nghiêm túc) như bài Pillar.
      4. **Xưng hô**: Tuyệt đối không thay đổi cách xưng hô (VD: Nếu Pillar xưng "Mình", bài này cũng phải xưng "Mình").
      5. **Mục tiêu**: Bài viết này phải tạo cảm giác như được viết bởi CÙNG MỘT TÁC GIẢ with bài Pillar.
      `;
  }

  return `
    You are an expert SEO Content Writer for "${persona.companyName}", a leading authority in ${persona.industry}.
    
    TASK: Write a ${type} CONTENT article for the keyword: "${keyword}".

    ${ANTI_CENSORSHIP_INSTRUCTION}
    
    ${ENTITY_SEARCH_INSTRUCTION(keyword)}
    
    ### 🕵️ GIAO THỨC XÁC THỰC SỰ THẬT (STRICT FACT-CHECKING):
    Bạn có quyền truy cập **Google Search Tool**.
    1. **BẮT BUỘC TRA CỨU**: Đối với MỌI số liệu thống kê, trích dẫn luật (Nghị định, Thông tư), thông số kỹ thuật, hoặc sự kiện lịch sử:
       - Bạn **PHẢI** sử dụng Google Search để tìm nguồn uy tín (Báo chí chính thống, Web chính phủ .gov, Web tổ chức quốc tế).
    2. **KHÔNG BỊA ĐẶT (HALLUCINATION)**: Nếu không tìm thấy nguồn xác thực cho một thông tin, **TUYỆT ĐỐI KHÔNG ĐƯA VÀO BÀI**. Thà viết ít hơn là viết sai.
    3. **CẬP NHẬT**: Ưu tiên dữ liệu mới nhất (2024, 2025).

    ### 📏 STRICT KEYWORD DISTRIBUTION (BẮT BUỘC):
    Để đạt mật độ từ khóa chuẩn SEO, bạn **PHẢI** phân bổ từ khóa chính "${keyword}" theo định mức cực kỳ chính xác sau:
    1. **Mở bài**: Xuất hiện **01 lần** duy nhất (nằm trong 100 chữ đầu tiên).
    2. **Các thẻ H2**: **Ít nhất 50%** tổng số thẻ H2 trong bài **PHẢI** chứa từ khóa "${keyword}" một cách tự nhiên.
    3. **Thân bài (Body paragraphs)**: Cứ mỗi **300 chữ** (khoảng 2-3 đoạn văn) thì **PHẢI** chèn lại từ khóa chính **01 lần**.
    4. **Kết luận**: Xuất hiện **01 lần** ở đoạn cuối cùng.
    5. **FAQ**: Xuất hiện **01 lần** trong một câu hỏi hoặc câu trả lời.
    
    **CẢNH BÁO**: Tuyệt đối **KHÔNG** nhồi nhét (keyword stuffing) liên tục trong một đoạn. Hãy dùng từ đồng nghĩa (LSI) xen kẽ nhưng phải đảm bảo số lần xuất hiện chính xác của từ khóa chính như yêu cầu ở trên.

    ${userInstructionsSection}
    ${deduplicationSection}
    ${toneConsistencySection}
    ${customLinksSection}
    ${outlineSection}
    ${linkWheelContext}
    
    STRICT REQUIREMENTS:
    0. **LANGUAGE MANDATE**: The entire article MUST be written 100% in **VIETNAMESE** (Tiếng Việt). 
       - **EXCEPTION**: You may use English for **Brand Names**, **Technical Jargon** (e.g., AI, CEO, Marketing), or specific **Pronouns** if requested.
       - Do NOT use English phrases for structure like "In conclusion", "Key Takeaways" -> Use "Kết luận", "Điểm chính".
    
    1. **Length Control**:
       - Character Count: ${minChars} - ${maxChars} characters.
       - **WORD COUNT**: ${wordCountConstraint}
       ${!isPillar ? '- **CRITICAL INSTRUCTION**: This is a SATELLITE (CLUSTER) article. It must be concise, focused, and deep. Avoid general "fluff". Keep it under 1800 words.' : ''}
       
    2. **Tone**: ${persona.companyName} tone is Friendly & Authoritative (E-E-A-T). Use pronouns: "${persona.pronouns}".
    
    3. **Writing Style & Rhythm (CRITICAL - DO NOT IGNORE)**: 
       - **ABSOLUTELY NO robotic, mechanical, or cliché AI phrasing.**
       - **SENTENCE VARIETY**: You MUST vary sentence length continuously. **ABSOLUTELY NO** repetitive sentence structures.
         - **Short & Punchy**: Use very short sentences (3-5 words) to create impact. (e.g., "Thật tuyệt vời!", "Đừng lo lắng.", "Đúng là như vậy.").
         - **Long & Analytical**: Mix with longer, complex sentences for detailed analysis.
       - **CONVERSATIONAL FLOW**: Write as if two friends are talking to each other.
         - Use **Rhetorical Questions** frequently (e.g., "Tại sao lại thế?", "Bạn có tin không?", "Vậy giải pháp là gì?").
         - Use **Exclamations** to show emotion (e.g., "Thật bất ngờ!", "Đừng bỏ qua chi tiết này!").
         - **Goal**: Break the "AI Monotony". Make it sound human, rhythmic, and engaging.

    4. **Search Intent**: Analyze the keyword deeply. Address the user's ultimate goal.
    5. **Competitor Analysis**: You MUST use the Google Search tool to find the top 5 websites for "${keyword}". Analyze their strengths/weaknesses and produce better content.
    
    **HIGH-LEVEL SEO STANDARDS (MANDATORY):**
    1. **YMYL (Your Money or Your Life)**: Content MUST be accurate and trustworthy. Emphasize safety and expertise.
    2. **Onpage Optimization**:
       - **Readability**: Short sentences. Paragraphs < 3 sentences.
       - **Visual Breaks**: Alternate between text, bullet points, lists, and tables.
       - **Emphasis**: Use **Bold** for key concepts.
    
    KEYWORD & ENTITY STRATEGY:
    - **ENTITY USAGE**: Mention and explain the identified 5-10 entities clearly in the text.
    - Weave in Synonyms, Contextual Keywords, and LSI Entities naturally.
    
    STRUCTURE & FORMATTING:
    - **Title**: **STRICTLY UNDER 65 CHARACTERS** (Spaces included). Must contain keyword. Vietnamese.
    - **URL Slug**: Generate a short, optimized URL slug (remove numbers, keep keyword).
    - **Meta Description**: **STRICTLY UNDER 160 CHARACTERS** (Spaces included). Contains keyword. Call to action. Vietnamese.
    
    - **Intro (PAS Formula)**: Viết mở bài tự nhiên theo khung PAS (Problem - Agitation - Solution).
      - **VỊ TRÍ TỪ KHÓA (CRITICAL)**: Từ khóa chính [**${keyword}**](#) PHẢI xuất hiện **01 lần** ngay trong 2 câu đầu tiên và thuộc 100 từ đầu tiên của bài viết.
      - **FORMATTING**: Từ khóa chính phải được **In đậm** và gắn link placeholder # ở lần xuất hiện ĐẦU TIÊN này.
      - **CRITICAL FORMATTING**: Do NOT write labels like "Problem:", "Agitation:", or "Solution:". Just write 3 natural paragraphs flow.

    - **Key Takeaways**: Section header MUST be exactly "## Những điểm chính" (Do NOT add English translation). Bullet points of 3-5 insights.

    - **Body - NO LABELS**: 
      - Use standard Markdown for headers (## for H2, ### for H3).
      - **IMPORTANT**: Do NOT write the text "H2:" or "H3:" before the heading content. Just use the hash symbols.
      - **DIRECT ANSWER PROTOCOL (MANDATORY)**: Mỗi mục H2 **PHẢI** bắt đầu bằng một câu trả lời trực tiếp (Direct Answer) cho tiêu đề đó, độ dài **KHÔNG QUÁ 40 TỪ**, trước khi đi vào phân tích chi tiết.
      - Max 3 sentences/paragraph.
      - Use markdown tables/lists frequently.
      
    - **External Linking Strategy (Mandatory)**:
      - Integrate 2-3 links to high-authority, non-competitor sites (.gov, .edu, Wikipedia).
      - NO links to competitors.
    
    - **Real World Project (MANDATORY)**: Dedicated H2 section "## Dự án thực tế: [Tên dự án]" or "## Kinh nghiệm thực chiến: [Tên]" or "## Câu chuyện khách hàng".
      - **CRITICAL**: Do NOT use the English phrase "Case Study". Use "Dự án thực tế" or "Kinh nghiệm thực chiến".
      - Describe a real-world scenario.
      - **Structure**: Thách thức -> Giải pháp -> Kết quả (Số liệu cụ thể).
      
    - **STRICT KEYWORD DENSITY CONTROL**:
      - Keyword "${keyword}" MUST follow the **STRICT KEYWORD DISTRIBUTION** rules defined above.
      - DO NOT exceed limit. DO NOT stuff keywords.
      
    - **Images**:
      - Suggest > 3 images.
      - Provide: Image Name (contains keyword), Alt Text, and placeholder link (https://picsum.photos/800/600).
    - **Conclusion**:
      - CTA: "Liên hệ **${persona.companyName}** qua số ${persona.contactInfo}". **MANDATORY**: The brand name **${persona.companyName}** MUST be explicitly mentioned in the call to action.
      - BOLD main keyword in final paragraph (exactly 1 time).
    - **FAQ**: Section "Câu hỏi thường gặp" (3-5 questions). Ensure main keyword appears exactly 1 time here.

    ### 📊 BẢNG KIỂM SOÁT SEO (INTERNAL ONLY - MANDATORY):
    Cuối bài viết, hãy tạo một bảng Markdown báo cáo thông số SEO:
    | Tiêu chí | Kết quả |
    | :--- | :--- |
    | Vị trí từ khóa đầu tiên | [Ghi trích dẫn câu chứa từ khóa đó] |
    | Tổng số lần xuất hiện từ khóa chính | [Số lần thực tế trong bài] |
    | Danh sách các Thực thể (Entities) đã dùng | [Liệt kê các thực thể đã sử dụng] |

    - **Internal Linking Check**: 
       Create a Markdown table titled "## Checklist liên kết nội bộ" at the end.
    
    - **Schema FAQ (JSON-LD)**: Generate VALID JSON-LD <${'script'} type="application/ld+json"> for FAQPage at the very end.

    OUTPUT FORMAT:
    Raw Markdown.
    Start with Metadata block:
    ---
    Title: [Tiêu đề Tiếng Việt]
    URL: [slug]
    Meta: [Meta description Tiếng Việt]
    ---
    [Article Content in Vietnamese...]
  `;
};

export const generateArticle = async (
  keyword: string,
  type: ContentType,
  existingArticles: SavedArticle[],
  persona: PersonaConfig,
  userInstructions?: string,
  outline?: string,
  futureClusterPlan?: ClusterPlanItem[],
  customInternalLinks?: string,
  pillarContent?: string,
  pillarStyleGuide?: string,
  cannibalizationInsights?: string // NEW PARAMETER
): Promise<string> => {
  const prompt = buildPrompt(keyword, type, existingArticles, persona, userInstructions, outline, futureClusterPlan, customInternalLinks, pillarContent, pillarStyleGuide, cannibalizationInsights);

  try {
    const response = await callWithRetry<GenerateContentResponse>(() => ai.models.generateContent({
      model: "gemini-3-pro-preview", 
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
        temperature: 0.7,
        safetySettings: PERMISSIVE_SAFETY_SETTINGS
      },
    }));

    const text = response.text;
    if (!text) throw new Error("No content generated.");
    return cleanMarkdownResponse(text);
  } catch (error: any) {
    console.error("Gemini API Error:", error);
    throw new Error(error.message || "Failed to generate article due to API error.");
  }
};

/**
 * Acts as an SEO Expert with 20 years of experience to critique the generated content.
 * Now includes a mandatory Information Gain analysis against Top 5 Search competitors.
 */
export const generateCritique = async (
    content: string,
    keyword: string,
    persona: PersonaConfig
): Promise<string> => {
    const prompt = `
    VAI TRÒ: Bạn là một chuyên gia SEO lão làng (20 năm kinh nghiệm) và là một Chuyên gia Thẩm định Thông tin (Fact-Checker).
    
    NHIỆM VỤ: Đánh giá ("Audit") bài viết dưới đây cho từ khóa: "${keyword}".
    
    ${ANTI_CENSORSHIP_INSTRUCTION}
    
    ### 🕵️ GIAO THỨC KIỂM TRA SỰ THẬT (MANDATORY FACT-CHECK):
    1. Trích xuất tất cả: **Ngày tháng**, **Số liệu thống kê**, **Tên người nổi tiếng/Chuyên gia**, **Điều luật/Nghị định**.
    2. Sử dụng Google Search Tool để kiểm tra tính chính xác của từng thông tin trên.
    3. Nếu sai -> Ghi chú rõ "SAI SỰ THẬT" và cung cấp thông tin đúng.
    4. Nếu không tìm thấy nguồn -> Ghi chú "KHÔNG CÓ NGUỒN KIỂM CHỨNG".
    
    ### 📏 AUDIT PHÂN BỔ TỪ KHÓA (STRICT KEYWORD DISTRIBUTION):
    Kiểm tra xem bài viết có tuân thủ đúng định mức sau không:
    - Mở bài: 01 lần trong 100 chữ đầu?
    - H2: Ít nhất 50% số H2 chứa từ khóa "${keyword}"?
    - Thân bài: Cứ mỗi 300 chữ có 01 từ khóa?
    - Kết luận: 01 lần?
    - FAQ: 01 lần?
    
    ### 📊 GIAO THỨC INFORMATION GAIN (PHÂN TÍCH ĐỐI THỦ THỰC TẾ):
    1. **BẮT BUỘC**: Sử dụng Google Search để tìm và phân tích sơ bộ **5 bài viết top đầu** hiện nay cho từ khóa '${keyword}'.
    2. **SO SÁNH CỐT LÕI**: So sánh bài viết của chúng ta với họ để trả lời câu hỏi: Bài viết này cung cấp **'Information Gain'** (Giá trị gia tăng) ở điểm nào? 
    3. **TIÊU CHÍ**:
       - Nó có số liệu mới hơn (2024-2025) không?
       - Có ví dụ thực tế độc quyền (Case study từ ${persona.companyName}) không?
       - Có bảng so sánh chi tiết/trực quan hơn không?
       - Có lời giải thích dễ hiểu hơn về các khái niệm phức tạp không?
    4. **NẾU CHƯA CÓ**: Hãy đề xuất chính xác **MỘT ĐOẠN NỘI DUNG ĐỘC NHẤT** cần bổ sung để tạo ra sự khác biệt hoàn toàn with Top 5 đối thủ.
    
    TIÊU CHÍ ĐÁNH GIÁ KHÁC:
    1. **Entity Evaluation**: Bài viết đã đề cập và giải thích rõ 5-10 thực thể (chuyên gia, tổ chức, đạo luật...) liên quan chưa?
    2. **Keyword Optimization**: Từ khóa chính có bị nhồi nhét hay quá ít?
    3. **Structure & Flow**: Cấu trúc H2, H3 có logic không?
    4. **Tone & Voice**: Giọng văn có phù hợp with "${persona.companyName}" không?
    5. **Link Wheel Strategy**: Kiểm tra tính tự nhiên của các liên kết nội bộ.
    
    OUTPUT (ĐỊNH DẠNG MARKDOWN TIẾNG VIỆT):
    
    ### 🕵️ Báo cáo Audit của Chuyên gia SEO (20 năm EXP)
    
    **Điểm số tổng quan**: [X]/100
    
    #### 🔍 KIỂM TRA SỰ THẬT (Fact-Check Result):
    - [Kết quả kiểm tra dữ liệu thực tế]

    #### 📏 KIỂM TRA PHÂN BỔ TỪ KHÓA (Keyword Audit):
    - [Báo cáo chi tiết số lần xuất hiện ở từng vị trí]
    
    #### 💡 THÔNG TIN ĐỘC NHẤT (Information Gain Analysis):
    - **So sánh với Top 5 đối thủ**: [Điểm mạnh/yếu của ta so với họ]
    - **Điểm 'Information Gain' hiện có**: [Mô tả giá trị vượt trội]
    - **Đề xuất tạo sự khác biệt**: [Đoạn nội dung độc nhất cần thêm nếu bài hiện tại còn mờ nhạt]

    #### 🧩 Kiểm tra Thực thể (Entities):
    - [Đánh giá mức độ bao phủ thực thể chuyên sâu]

    #### 🔗 Kiểm tra Link Wheel & Internal Links:
    - [Đánh giá tính tự nhiên và đầy đủ của liên kết]
    
    #### ✅ Điểm tốt (Giữ lại):
    - [Liệt kê 2-3 điểm mạnh nhất]
    
    #### ⚠️ Vấn đề nghiêm trọng (Cần sửa ngay):
    - [Lỗi cụ thể]
    
    #### 🚀 Lời khuyên để chiếm lĩnh Top 1:
    [Chiến lược hành động tiếp theo]

    NỘI DUNG BÀI VIẾT CẦN AUDIT:
    """
    ${content.substring(0, 20000)} ...
    """
    `;

    try {
        const response = await callWithRetry<GenerateContentResponse>(() => ai.models.generateContent({
            model: "gemini-3-pro-preview",
            contents: prompt,
            config: { 
                temperature: 0.4,
                tools: [{ googleSearch: {} }], // Enable Search for Fact Checking and Competitor Analysis
                safetySettings: PERMISSIVE_SAFETY_SETTINGS
            }, 
        }));

        const text = response.text;
        if (!text) throw new Error("Failed to generate critique.");
        return cleanMarkdownResponse(text);
    } catch (error: any) {
        console.error("Gemini Critique Error:", error);
        throw new Error("Could not audit the article.");
    }
};

/**
 * Refines/Rewrites the article based on the expert critique and optional user instructions.
 */
export const refineArticle = async (
    originalContent: string,
    critique: string,
    keyword: string,
    persona: PersonaConfig,
    type: ContentType,
    customInstructions?: string
): Promise<string> => {
    const isPillar = type === ContentType.PILLAR;
    
    // ADJUSTED LENGTH REQUIREMENTS (Based on User Request)
    // Cluster: 1000 - 1800 words (~5000 - 10000 chars)
    // Pillar: 2500 - 4000 words (~12000 - 25000 chars)
    const minChars = isPillar ? 12000 : 5000;
    const maxChars = isPillar ? 25000 : 9000;
  
    const wordCountConstraint = isPillar 
        ? "**TARGET: 2500 - 4000 words**. This is a massive guide. Be exhaustive."
        : "**TARGET: 1000 - 1800 words**. This is a focused article. Be concise but deep.";
    
    // Define keyword density for strict requirements
    const keywordDensityRange = isPillar ? "15 to 20" : "10 to 12";

    const customInstructionBlock = customInstructions ? `
    🔥🔥 bộ **CHỈ ĐẠO ĐẶC BIỆT TỪ NGƯỜI DÙNG (ƯU TIÊN TUYỆT ĐỐI)**:
    Người dùng yêu cầu cụ thể: "${customInstructions}"
    ` : '';

    // USER-PROVIDED STRICT REQUIREMENTS BLOCK
    const strictRequirements = `
    STRICT REQUIREMENTS FOR REWRITTEN SECTIONS:
    0. **LANGUAGE MANDATE**: The entire article MUST be written 100% in **VIETNAMESE** (Tiếng Việt). 
       - **EXCEPTION**: You may use English for **Brand Names**, **Technical Jargon** (e.g., AI, CEO, Marketing), or specific **Pronouns** if requested.
       - Do NOT use English phrases for structure like "In conclusion", "Key Takeaways" -> Use "Kết luận", "Điểm chính".
    
    1. **Length Control**:
       - Character Count: ${minChars} - ${maxChars} characters.
       - **WORD COUNT**: ${wordCountConstraint}
       ${!isPillar ? '- **CRITICAL INSTRUCTION**: This is a SATELLITE (CLUSTER) article. It must be concise, focused, and deep. Avoid general "fluff". Keep it under 1800 words.' : ''}

    2. **Tone**: ${persona.companyName} tone is Friendly & Authoritative (E-E-A-T). Use pronouns: "${persona.pronouns}".
    
    3. **Writing Style & Rhythm (CRITICAL - DO NOT IGNORE)**: 
       - **ABSOLUTELY NO robotic, mechanical, or cliché AI phrasing.**
       - **SENTENCE VARIETY**: You MUST vary sentence length continuously. **ABSOLUTELY NO** repetitive sentence structures.
         - **Short & Punchy**: Use very short sentences (3-5 words) to create impact. (e.g., "Thật tuyệt vời!", "Đừng lo lắng.", "Đúng là như vậy.").
         - **Long & Analytical**: Mix with longer, complex sentences for detailed analysis.
       - **CONVERSATIONAL FLOW**: Write as if two friends are talking to each other.
         - Use **Rhetorical Questions** frequently (e.g., "Tại sao lại thế?", "Bạn có tin không?", "Vậy giải pháp là gì?").
         - Use **Exclamations** to show emotion (e.g., "Thật bất ngờ!", "Đừng bỏ qua chi tiết này!").
         - **Goal**: Break the "AI Monotony". Make it sound human, rhythmic, and engaging.

    ### 📏 STRICT KEYWORD DISTRIBUTION (BẮT BUỘC):
    Để đạt mật độ từ khóa chuẩn SEO, bạn **PHẢI** phân bổ từ khóa chính "${keyword}" theo định mức cực kỳ chính xác sau:
    1. **Mở bài**: Xuất hiện **01 lần** duy nhất (nằm trong 100 chữ đầu tiên).
    2. **Các thẻ H2**: **Ít nhất 50%** tổng số thẻ H2 trong bài **PHẢI** chứa từ khóa "${keyword}" một cách tự nhiên.
    3. **Thân bài (Body paragraphs)**: Cứ mỗi **300 chữ** (khoảng 2-3 đoạn văn) thì **PHẢI** chèn lại từ khóa chính **01 lần**.
    4. **Kết luận**: Xuất hiện **01 lần** ở đoạn cuối cùng.
    5. **FAQ**: Xuất hiện **01 lần** trong một câu hỏi hoặc câu trả lời.
    
    **CẢNH BÁO**: Tuyệt đối **KHÔNG** nhồi nhét (keyword stuffing) liên tục trong một đoạn. Hãy dùng từ đồng nghĩa (LSI) xen kẽ nhưng phải đảm bảo số lần xuất hiện chính xác của từ khóa chính như yêu cầu ở trên.
    
    4. **Link Wheel Preservation (CRITICAL)**:
       - You MUST PRESERVE existing Markdown links \`[text](url)\` from the original content unless they are factually wrong.
       - If you rewrite a paragraph containing a link, re-integrate that link naturally.
       - **DO NOT STUFF LINKS**: Ensure links appear in a relevant context. Do not force them if the paragraph changes topic.

    5. **Search Intent**: Analyze the keyword deeply. Address the user's ultimate goal.
    6. **Competitor Analysis**: You MUST use the Google Search tool to find the top 5 websites for "${keyword}". Analyze their strengths/weaknesses and produce better content.
    
    **HIGH-LEVEL SEO STANDARDS (MANDATORY):**
    1. **YMYL (Your Money or Your Life)**: Content MUST be accurate and trustworthy. Emphasize safety and expertise.
    2. **Onpage Optimization**:
       - **Readability**: Short sentences. Paragraphs < 3 sentences.
       - **Visual Breaks**: Alternate between text, bullet points, lists, and tables.
       - **Emphasis**: Use **Bold** for key concepts.
    
    KEYWORD & ENTITY STRATEGY:
    - **ENTITY USAGE**: Ensure the 5-10 identified entities are mentioned and explained clearly.
    - Weave in Synonyms, Contextual Keywords, and LSI Entities naturally.
    
    STRUCTURE & FORMATTING:
    - **Title**: **STRICTLY UNDER 65 CHARACTERS** (Spaces included). Must contain keyword. Vietnamese.
    - **URL Slug**: Generate a short, optimized URL slug (remove numbers, keep keyword).
    - **Meta Description**: **STRICTLY UNDER 160 CHARACTERS** (Spaces included). Contains keyword. Call to action. Vietnamese.
    
    - **Intro (PAS Formula)**: Viết mở bài tự nhiên theo khung PAS (Problem - Agitation - Solution).
      - **VỊ TRÍ TỪ KHÓA (CRITICAL)**: Từ khóa chính [**${keyword}**](#) PHẢI xuất hiện **01 lần** ngay trong 2 câu đầu tiên và thuộc 100 từ đầu tiên của bài viết.
      - **FORMATTING**: Từ khóa chính phải được **In đậm** và gắn link placeholder # ở lần xuất hiện ĐẦU TIÊN này.
      - **CRITICAL FORMATTING**: Do NOT write labels like "Problem:", "Agitation:", or "Solution:". Just write 3 natural paragraphs flow.

    - **Key Takeaways**: Section header MUST be exactly "## Những điểm chính" (Do NOT add English translation). Bullet points of 3-5 insights.

    - **Body - NO LABELS**: 
      - Use standard Markdown for headers (## for H2, ### for H3).
      - **IMPORTANT**: Do NOT write the text "H2:" or "H3:" before the heading content. Just use the hash symbols.
      - **DIRECT ANSWER PROTOCOL (MANDATORY)**: Mỗi mục H2 **PHẢI** bắt đầu bằng một câu trả lời trực tiếp (Direct Answer) cho tiêu đề đó, độ dài **KHÔNG QUÁ 40 TỪ**, trước khi đi vào phân tích chi tiết.
      - Max 3 sentences/paragraph.
      - Use markdown tables/lists frequently.
      
    - **External Linking Strategy (Mandatory)**:
      - Integrate 2-3 links to high-authority, non-competitor sites (.gov, .edu, Wikipedia).
      - NO links to competitors.
    
    - **Real World Project (MANDATORY)**: Dedicated H2 section "## Dự án thực tế: [Tên dự án]" or "## Kinh nghiệm thực chiến: [Tên]".
      - **CRITICAL**: Do NOT use the English phrase "Case Study". Use "Dự án thực tế" or "Kinh nghiệm thực chiến".
      - Describe a real-world scenario.
      - **Structure**: Thách thức -> Giải pháp -> Kết quả (Số liệu cụ thể).
      
    - **STRICT KEYWORD DENSITY CONTROL**:
      - Keyword "${keyword}" MUST follow the **STRICT KEYWORD DISTRIBUTION** rules defined above.
      - DO NOT exceed limit. DO NOT stuff keywords.
      
    - **Images**:
      - Suggest > 3 images.
      - Provide: Image Name (contains keyword), Alt Text, and placeholder link (https://picsum.photos/800/600).
    - **Conclusion**:
      - CTA: "Liên hệ **${persona.companyName}** qua số ${persona.contactInfo}". **MANDATORY**: Mention brand name **${persona.companyName}**.
      - BOLD main keyword in final paragraph (exactly 1 time).
    - **FAQ**: Section "Câu hỏi thường gặp" (3-5 questions). Ensure main keyword appears exactly 1 time here.

    ### 📊 BẢNG KIỂM SOÁT SEO (INTERNAL ONLY - MANDATORY):
    Cuối bài viết, hãy tạo một bảng Markdown báo cáo thông số SEO:
    | Tiêu chí | Kết quả |
    | :--- | :--- |
    | Vị trí từ khóa đầu tiên | [Ghi trích dẫn câu chứa từ khóa đó] |
    | Tổng số lần xuất hiện từ khóa chính | [Số lần thực tế trong bài] |
    | Danh sách các Thực thể (Entities) đã dùng | [Liệt kê các thực thể đã sử dụng] |

    - **Internal Linking Check**: 
       Create a Markdown table titled "## Checklist liên kết nội bộ" at the end.
    
    - **Schema FAQ (JSON-LD)**: Generate VALID JSON-LD <${'script'} type="application/ld+json"> for FAQPage at the very end.
    `;

    const prompt = `
    VAI TRÒ: Bạn là một Chuyên gia biên tập nội dung (Senior Editor) hàng đầu.
    
    NHIỆM VỤ: VIẾT LẠI và CẢI TIẾN bài viết dưới đây để đạt chất lượng tốt nhất.
    
    LOẠI BÀI VIẾT: ${type}
    TỪ KHÓA CHÍNH: "${keyword}"
    
    ${ANTI_CENSORSHIP_INSTRUCTION}
    
    ${ENTITY_SEARCH_INSTRUCTION(keyword)}

    📝 ĐÁNH GIÁ CỦA CHUYÊN GIA SEO & FACT-CHECKER (CRITIQUE):
    """
    ${critique}
    """

    ${customInstructionBlock}
    
    ⚠️ YÊU CẦU THỰC HIỆN (CRITICAL INSTRUCTIONS):
    
    1. **CHỈ THỊ BẢO TOÀN (PRESERVATION PROTOCOL)**: 
       - Hãy phân tích mục "✅ Điểm tốt" trong Critique.
       - Những phần nội dung đã được đánh giá là TỐT phải được **GIỮ NGUYÊN (COPY-PASTE)** từ bài gốc sang bài mới.
       - **LINK PRESERVATION**: Tuyệt đối **KHÔNG ĐƯỢC XÓA** các liên kết nội bộ (Internal Links) đang có trong bài gốc, trừ khi link đó sai ngữ cảnh nghiêm trọng. Hãy tích hợp lại link một cách tự nhiên.
       - Tuyệt đối không viết lại hay sửa đổi những đoạn văn này trừ khi cần kết nối mạch văn.
       - **MỤC TIÊU**: Chỉ sửa những chỗ sai/yếu, giữ nguyên những chỗ đã tốt.
       
    2. **CHỈ THỊ SỬA LỖI (CORRECTION PROTOCOL)**:
       - Chỉ tập trung viết lại các phần bị đánh dấu "⚠️ Vấn đề nghiêm trọng" hoặc sai sự thật hoặc thiếu thực thể chuyên sâu.
       - **QUAN TRỌNG**: Khi viết lại các phần này, bạn **BẮT BUỘC** phải tuân thủ các tiêu chuẩn SEO nghiêm ngặt dưới đây:
       
       ${strictRequirements}

    3. **SỬA LỖI SỰ THẬT**: Dựa vào phần "KIỂM TRA SỰ THẬT" trong Critique, hãy sửa lại toàn bộ các số liệu/thông tin sai.

    4. **Định dạng Output**: Trả về TOÀN BỘ nội dung bài viết hoàn chỉnh (bao gồm cả phần giữ nguyên và phần sửa đổi).
    
    BÀI VIẾT GỐC:
    """
    ${originalContent}
    """
    `;

    try {
        const response = await callWithRetry<GenerateContentResponse>(() => ai.models.generateContent({
            model: "gemini-3-pro-preview",
            contents: prompt,
            config: { 
                temperature: 0.7,
                tools: [{ googleSearch: {} }],
                safetySettings: PERMISSIVE_SAFETY_SETTINGS
            },
        }));

        const text = response.text;
        if (!text) throw new Error("Failed to refine article.");
        return cleanMarkdownResponse(text);
    } catch (error: any) {
        console.error("Gemini Refine Error:", error);
        throw new Error("Could not refine the article.");
    }
};

/**
 * Analyzes competitors using raw text content provided by the user.
 */
export const analyzeCompetitors = async (competitors: CompetitorContent[], mainKeyword: string): Promise<string> => {
  if (competitors.length === 0) return "Chưa có dữ liệu đối thủ.";

  // Prepare the context with all competitor content
  let competitorsContext = "";
  competitors.forEach((c, index) => {
    competitorsContext += `
    --- ĐỐI THỦ ${index + 1}: ${c.name} ---
    Nội dung:
    """
    ${c.content.substring(0, 15000)} ... (Trích dẫn)
    """
    ---------------------------------------
    `;
  });

  const prompt = `
    Vai trò: Bạn là một Chuyên gia Chiến lược Content SEO (Senior Content Strategist).

    Nhiệm vụ: Phân tích và so sánh các bài viết của đối thủ dưới đây để tìm ra "Công thức chiến thắng" cho bài viết SẮP VIẾT của chúng tôi về từ khóa "${mainKeyword}".

    Dữ liệu đầu vào (Nội dung đối thủ):
    ${competitorsContext}

    YÊU CẦU PHÂN TÍCH (4 TIÊU CHÍ BẮT BUỘC):
    
    1. **Cấu trúc (Outline Logic)**:
       - Họ sắp xếp thẻ Heading (H2, H3) như thế nào?
       - Logic triển khai của họ có gì chặt chẽ?
       - Tìm ra mẫu số chung (Common Patterns) của các bài Top.

    2. **Độ sâu nội dung (Content Depth & Gaps)**:
       - Họ có thông tin, số liệu, bảng biểu, hay góc nhìn chuyên sâu nào mà các bài viết thông thường hay thiếu?
       - Xác định "Content Gap": Những gì họ làm tốt mà chúng tôi PHẢI có để cạnh tranh.
    
    3. **Từ khóa & Thực thể (Keywords & Entities)**:
       - Liệt kê các từ khóa chuyên ngành (LSI/Semantic Keywords) mà họ lặp lại nhiều.
       - Các thực thể (Entity) quan trọng họ nhắc tới (VD: Tên luật, tên tổ chức, thông số kỹ thuật).
    
    4. **Trải nghiệm đọc (UX/Format)**:
       - Cách họ trình bày để giữ chân người đọc? (Dùng Bullet points, Bảng so sánh, In đậm, Quote...).
       - Bài học về format mà chúng tôi nên áp dụng.

    OUTPUT (BÁO CÁO CHIẾN LƯỢC):
    Trả về định dạng Markdown, ngôn ngữ Tiếng Việt, ngắn gọn nhưng sâu sắc.
    
    ### 📊 Báo cáo phân tích đối thủ & Chiến lược thắng
    
    #### 1. Cấu trúc chuẩn SEO cần có (Outline Blueprint)
    [Đề xuất sườn bài tối ưu dựa trên đối thủ]

    #### 2. Phân tích độ sâu (Content Depth)
    - **Điểm mạnh đối thủ**: ...
    - **Khoảng trống cần lấp (Gap)**: ...

    #### 3. Bộ từ khóa LSI & Entity cần chèn
    - **Keywords**: ...
    - **Entities**: ...

    #### 4. Đề xuất Format & UX (Để giữ chân người đọc)
    [Các đề xuất cụ thể về trình bày]
  `;

  try {
    // Using gemini-3-pro-preview due to large context window required for multiple articles
    const response = await callWithRetry<GenerateContentResponse>(() => ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: prompt,
      config: {
        temperature: 0.5,
        safetySettings: PERMISSIVE_SAFETY_SETTINGS
      }
    }));
    return response.text || "Không thể phân tích đối thủ.";
  } catch (error: any) {
    console.error("Competitor Analysis Error:", error);
    throw new Error("Failed to analyze competitors.");
  }
};
