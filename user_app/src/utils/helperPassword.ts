export interface ValidationRule {
  regex: RegExp;
  message: string;
}

export const normalCharacterRegex = /[a-z]/;
export const uppercaseCharacterRegex = /[A-Z]/;
export const appearNumberChar = /(?=.*[0-9])/;

export const validationHint = (value: string, rules: ValidationRule[]) => {
  return rules.map(rule => ({
    message: rule.message,
    pass: rule.regex.test(value),
  }));
};