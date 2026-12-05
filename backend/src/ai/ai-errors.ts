import { ApiCodedException } from '../common/api-coded.exception';

const errors = {
  AI_NOT_FOUND: [404, 'Không tìm thấy cuộc trò chuyện hoặc tin nhắn.'],
  AI_INVALID_REQUEST: [400, 'Dữ liệu gửi lên không hợp lệ.'],
  AI_INVALID_MODEL: [400, 'Model không được phép hoặc không hỗ trợ chat văn bản.'],
  AI_IDEMPOTENCY_CONFLICT: [409, 'Mã yêu cầu đã được dùng cho nội dung khác.'],
  AI_TURN_IN_PROGRESS: [409, 'Cuộc trò chuyện đang xử lý một lượt hỏi.'],
  AI_RETRY_NOT_AVAILABLE: [409, 'Tin nhắn này hiện không thể gửi lại.'],
  AI_ATTACHMENTS_EXIST: [409, 'Cuộc trò chuyện có tệp đính kèm cần được xử lý trước khi xóa.'],
  AI_ATTACHMENT_NOT_FOUND: [404, 'Không tìm thấy ảnh hoặc phiên tải ảnh.'],
  AI_ATTACHMENT_USED: [409, 'Ảnh đã được gắn vào một tin nhắn.'],
  AI_ATTACHMENT_EXPIRED: [409, 'Phiên tải ảnh đã hết hạn hoặc bị hủy.'],
  AI_ATTACHMENT_INVALID: [422, 'Ảnh bị hỏng hoặc nội dung ảnh không khớp với thông tin tải lên.'],
  AI_ATTACHMENT_LIMIT: [413, 'Ảnh vượt giới hạn dung lượng, số lượng hoặc kích thước cho phép.'],
  AI_IMAGE_MODEL: [422, 'Model hiện tại chưa được cấu hình hoặc không hỗ trợ ảnh đầu vào.'],
  AI_IMAGE_CONFIG: [503, 'Chức năng gửi ảnh chưa được cấu hình.'],
  AI_STORAGE_UNAVAILABLE: [503, 'Kho ảnh tạm thời không khả dụng. Vui lòng thử lại sau.'],
  AI_RATE_LIMIT: [429, 'Bạn đã gửi quá nhiều lượt hỏi. Vui lòng thử lại sau.'],
  AI_CONTEXT_LIMIT: [422, 'Câu hỏi vượt ngân sách token của model. Hãy rút ngắn câu hỏi.'],
  AI_GEMINI_CONFIG: [503, 'Trợ lý AI chưa được cấu hình hoặc khóa Gemini không hợp lệ.'],
  AI_GEMINI_RATE_LIMIT: [429, 'Gemini đang giới hạn tần suất hoặc đã hết hạn mức. Vui lòng thử lại sau.'],
  AI_GEMINI_TIMEOUT: [504, 'Gemini phản hồi quá thời gian chờ. Bạn có thể gửi lại câu hỏi.'],
  AI_GEMINI_UNAVAILABLE: [503, 'Gemini tạm thời không khả dụng. Bạn có thể gửi lại câu hỏi.'],
  AI_GEMINI_NETWORK: [503, 'Không thể kết nối với Gemini. Bạn có thể gửi lại câu hỏi.'],
  AI_GEMINI_EMPTY: [502, 'Gemini không trả về nội dung. Bạn có thể gửi lại câu hỏi.'],
  AI_GEMINI_BLOCKED: [422, 'Gemini đã chặn nội dung theo chính sách an toàn.'],
  AI_TURN_EXPIRED: [504, 'Lượt hỏi trước đã hết thời gian xử lý. Bạn có thể gửi lại câu hỏi.'],
  AI_DATABASE: [503, 'Chưa thể xác nhận kết quả đã được lưu. Hãy tải lại cuộc trò chuyện.'],
} as const;

export class AiError extends ApiCodedException {
  constructor(readonly aiCode: keyof typeof errors, data?: Record<string, string>) {
    const [status, message] = errors[aiCode];
    super(status, aiCode, message, data);
  }
}

export function storedAiError(code: string | null, data: Record<string, string>) {
  return new AiError(code && Object.hasOwn(errors, code) ? code as keyof typeof errors : 'AI_RETRY_NOT_AVAILABLE', data);
}
