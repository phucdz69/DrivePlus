// Kiểm tra chuỗi nhập vào có phải email hoặc số điện thoại hợp lệ không
export const validateIdentifier = (input) => {
  if (!input) return false;
  
  // Biểu thức chính quy (Regex) cơ bản cho Email và Số điện thoại VN
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const phoneRegex = /(84|0[35789])+([0-9]{8})\b/;

  return emailRegex.test(input) || phoneRegex.test(input);
};