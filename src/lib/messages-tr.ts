import type { ErrorKind, Progress } from "./providers/types";

// What the user reads. Plain Turkish, and always says what to do next (PROMPT.md part 9).
export function errorText(kind: ErrorKind, label: string): string {
  switch (kind) {
    case "network":
      return "İnternet bağlantısı yok gibi görünüyor. Bağlantıyı kontrol edip mesajınızı tekrar gönderin.";
    case "login_required":
      return `${label} hesabına yeniden giriş yapılması gerekiyor. Lütfen Canberk'e haber verin.`;
    case "quota":
      return `${label} kullanım hakkı şimdilik doldu. Lütfen daha sonra tekrar deneyin.`;
    case "rate_limit":
      return `${label} şu an çok yoğun, birkaç kez denendi ama cevap alınamadı. "Tekrar dene"ye basın ya da sağ üstten başka bir yapay zeka seçin.`;
    case "timeout":
      return "Cevap çok uzun sürdüğü için durduruldu. Mesajınızı tekrar gönderebilirsiniz.";
    case "cancelled":
      return "Durduruldu.";
    case "not_installed":
      return `${label} programı bu bilgisayarda bulunamadı. Lütfen Canberk'e haber verin.`;
    case "no_answer":
      return `${label} bu mesaja cevap veremedi. Mesajı biraz farklı yazarak tekrar deneyin.`;
    case "unknown":
      return "Bir sorun oldu, cevap alınamadı. Tekrar deneyin; sorun sürerse Canberk'e haber verin.";
  }
}

/** The AI stayed busy after every try; its allowance is not used up, so only this message moves on. */
export const busySwitchText = (label: string, next: string) => `${label} şu an çok yoğun, bu mesajı ${next} cevaplıyor.`;

export const slowSwitchText = (label: string, next: string) => `${label} cevabı zamanında yetiştiremedi, bu mesajı ${next} cevaplıyor.`;

export const loginSwitchText = (label: string, next: string) => `${label} için Ayarlar'dan yeniden giriş yapmak gerekiyor, bu mesajı ${next} cevaplıyor.`;

export const failedSwitchText = (label: string, next: string) => `${label} şu an cevap veremedi, bu mesajı ${next} cevaplıyor.`;

/** The line shown while an answer is being prepared. */
export function progressText(p: Progress, label: string): string {
  switch (p.phase) {
    case "starting":
      return `${label} açılıyor`;
    case "thinking":
      return "Düşünüyor";
    case "reading":
      return p.file ? `Dosya okuyor: ${p.file}` : "Dosya okuyor";
    case "looking":
      return "Klasöre bakıyor";
    case "working":
      return "Çalışıyor";
    case "writing":
      return "Cevabı yazıyor";
    case "waiting":
      return `${label} şu an yoğun, sıra bekleniyor`;
    case "restarting":
      return `${label} yoğun olduğu için mesajınız yeniden gönderildi (${p.attempt}. deneme)`;
  }
}

export const BUSY_TEXT = "Önceki mesajın cevabı hâlâ hazırlanıyor. Bitmesini bekleyin ya da Durdur'a basın.";
export const EMPTY_TEXT = "Lütfen bir mesaj yazın.";
export const TOO_LONG_TEXT = "Mesaj çok uzun. Lütfen daha kısa parçalar halinde gönderin.";
export const NOTHING_TO_RETRY_TEXT = "Bu sohbette tekrar sorulacak bir mesaj yok.";
export const UNKNOWN_MODEL_TEXT = "Bu model ya da düşünme seviyesi şu an kullanılamıyor. Listeden başka bir seçim yapın.";
export const UNKNOWN_CUSTOMER_TEXT = "Bu klasör bulunamadı. Listeden tekrar seçin.";
export const UNKNOWN_UPLOAD_TEXT = "Eklediğiniz dosyalardan biri bulunamadı. Dosyayı yeniden ekleyip tekrar gönderin.";
export const FILES_SAVED_TEXT = "Dosyalar hazırlandı ve kaydedildi.";
export const FILE_SAVE_FAILED_TEXT = "(Dosya klasöre kaydedilemedi. Metni Kopyala ile alabilirsiniz; sorun sürerse Canberk'e haber verin.)";
export const UPLOAD_TOO_BIG_TEXT = "Dosya çok büyük. En fazla 500 MB'lık dosyalar eklenebilir.";

/** All AIs are used up: the request is kept and can be sent again later (PROMPT.md 4.2). */
export function allExhaustedText(when: string | null): string {
  const next = when ? `İlk hak ${when} yenileniyor; o zaman` : "Biraz sonra";
  return `Bütün yapay zekaların kullanım hakkı şimdilik doldu. İsteğiniz kaydedildi. ${next} "Tekrar dene"ye basabilirsiniz.`;
}
