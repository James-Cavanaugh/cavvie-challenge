/** The stored form, "+15550100123", or null when it isn't a phone number. Same rules as clean_phone in backend/cavvie/schemas.py. */
export function cleanPhone(raw: string): string | null {
  const text = raw.trim();
  if (!/^\+?[\d\s().-]+$/.test(text)) return null;
  let digits = text.replace(/\D/g, "");
  if (!text.startsWith("+")) {
    if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
    if (digits.length !== 10) return null;
    digits = `1${digits}`;
  }
  return (digits.startsWith("1") ? /^1[2-9]\d{9}$/ : /^[2-9]\d{7,14}$/).test(digits) ? `+${digits}` : null;
}

/** "(555) 010-0123". Numbers from elsewhere stay as they are. */
export function showPhone(phone: string): string {
  const us = phone.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return us ? `(${us[1]}) ${us[2]}-${us[3]}` : phone;
}

/** Opens the texting app with the message ready to edit. "?&body=" is the form both iPhones and Android read. */
export const textLink = (phone: string, message: string) => `sms:${phone}?&body=${encodeURIComponent(message)}`;

export const PHONE_ERROR = "Enter a phone number with its area code.";
