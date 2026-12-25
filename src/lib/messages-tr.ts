import type { ErrorKind } from "./providers/types";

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
      return `${label} şu an çok yoğun. Bir iki dakika bekleyip tekrar deneyin.`;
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

export const BUSY_TEXT = "Önceki mesajın cevabı hâlâ hazırlanıyor. Bitmesini bekleyin ya da Durdur'a basın.";
export const EMPTY_TEXT = "Lütfen bir mesaj yazın.";
export const TOO_LONG_TEXT = "Mesaj çok uzun. Lütfen daha kısa parçalar halinde gönderin.";
export const READ_ONLY_TEXT = "Eski günlerin sohbetleri yalnızca okunabilir. Devam etmek için yeni bir sohbet açın.";
export const NOTHING_TO_RETRY_TEXT = "Bu sohbette tekrar sorulacak bir mesaj yok.";
export const UNKNOWN_MODEL_TEXT = "Bu model ya da düşünme seviyesi şu an kullanılamıyor. Listeden başka bir seçim yapın.";
export const UNKNOWN_CUSTOMER_TEXT = "Bu müşteri klasörü bulunamadı. Listeden tekrar seçin.";
export const UNKNOWN_UPLOAD_TEXT = "Eklediğiniz dosyalardan biri bulunamadı. Dosyayı yeniden ekleyip tekrar gönderin.";
export const FILES_SAVED_TEXT = "Dosyalar hazırlandı ve kaydedildi.";
export const FILE_SAVE_FAILED_TEXT = "(Dosya klasöre kaydedilemedi. Metni Kopyala ile alabilirsiniz; sorun sürerse Canberk'e haber verin.)";
export const UPLOAD_TOO_BIG_TEXT = "Dosya çok büyük. En fazla 500 MB'lık dosyalar eklenebilir.";

/** All AIs are used up: the request is kept and can be sent again later (PROMPT.md 4.2). */
export function allExhaustedText(when: string | null): string {
  const next = when ? `İlk hak ${when} yenileniyor; o zaman` : "Biraz sonra";
  return `Bütün yapay zekaların kullanım hakkı şimdilik doldu. İsteğiniz kaydedildi. ${next} "Tekrar dene"ye basabilirsiniz.`;
}
