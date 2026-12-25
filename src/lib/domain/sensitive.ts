/**
 * Categories where a list of names should not be read as advice: health, money, law.
 * They are kept off the front page, and their result pages carry a warning.
 */
const SENSITIVE_NAME = /의료|병원|의원|치과|한의|약국|의약|약품|건강기능|보험|은행|뱅킹|카드|대출|금융|투자|증권|주식|코인|암호화폐|법률|변호사|세무|성형|피부과/u;
const SENSITIVE_KEY = /health|medical|clinic|hospital|dental|pharma|insurance|bank|finance|loan|invest|crypto|legal|law/i;

export function isSensitiveCategory(key: string, nameKo: string): boolean {
  return SENSITIVE_KEY.test(key) || SENSITIVE_NAME.test(nameKo);
}
