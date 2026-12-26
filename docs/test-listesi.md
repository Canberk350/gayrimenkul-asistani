# Babamla deneme listesi (27 Aralık 2026)

Her maddeyi babam kendisi yapsın, ben yalnızca izleyeyim. Takıldığı, sorduğu ya da "keşke şöyle olsa" dediği her şeyi en alttaki "Notlar" kısmına yaz. Gerçek kotaları bitirmemek için her denemede kısa mesajlar kullan.

## 0. Hazırlık (ben, babam gelmeden)
- [ ] 3210'daki sunucuyu kapatıp yeniden başlat (Faz 2 build'i ile). `http://127.0.0.1:3210` açılıyor.
- [ ] Ayarlar ekranında üç yapay zeka da "giriş yapılmış" görünüyor. agy kotasına bak, not al: ____ %
- [ ] Model menüsünde "Otomatik (önerilen)" seçili.
- [ ] emlak-ofisim'in git durumu temiz (`git status`). Denemeden sonra yalnızca `yapay-zeka/` klasörleri eklenmiş olmalı.

## 1. Temel sohbet
- [ ] Babam bir selam yazıp Enter'a bastı, cevap geldi. Yazı büyüklüğü rahat okunuyor mu?
- [ ] Shift+Enter ile alt satıra geçti.
- [ ] Uzun bir cevabı "Kopyala" ile alıp WhatsApp'a yapıştırdı.
- [ ] Cevap sürerken "Durdur"a bastı; "Durduruldu." çıktı.
- [ ] Yeni sohbet açtı, sol taraftan eski sohbete geri döndü, arama kutusuyla eski bir sohbeti buldu.
- [ ] Açık/koyu tema düğmesini denedi; hangisini sevdi? ____
- [ ] Cevabın altındaki (i) işaretine gelip hangi yapay zekanın cevap verdiğini gördü.

## 2. Müşteri klasörü ve dosyalar
- [ ] Yeni ilanın adı asistana yazıldı, `İLANLARIM/AKTİF İLANLARIM/` içinde klasörü açıldı ve üstteki listede çıktı. "Satıldı" yazılıp Taşı'ya basılınca listeden kalktı.
- [ ] Ekran görüntüsünü Ctrl + V ile yapıştırdı, asistan içindekini okudu.
- [ ] Beklerken noktaların yanında ne yapıldığı yazdı.
- [ ] "Bu müşterinin klasöründe hangi belgeler var?" diye sordu, cevap klasörle uyuşuyor.
- [ ] Müşteri için ilan metni istedi. Dosya `MÜŞTERİLER/<müşteri>/yapay-zeka/<tarih saat>/` içine kaydedildi. "Klasörde göster" Gezgin'i açtı.
- [ ] İlan metnindeki fiyat, m², oda sayısı belgelerle aynı. Eksik bilgiyi uydurmak yerine sordu.
- [ ] Metinde kimlik no, telefon, adres gibi kişisel bilgi yok.
- [ ] Sol alttaki + ile bir fotoğraf ya da PDF ekleyip "bunu özetle" dedi.
- [ ] Bir dosyayı sürükleyip sohbetin üstüne bıraktı.
- [ ] Denemeden sonra müşteri klasöründeki asıl dosyalar duruyor, hiçbiri değişmemiş.

## 3. Pazarlama raporu (bu gece denendi, başarılı)
Bu gece gerçek ofiste denendi: rapor 90 saniyede geldi. Yetki belgesindeki el yazısı tutarı okudu, başka mülke ait görünen bir yer gösterme belgesini fark etti, portal rakamlarını uydurmadı. WhatsApp özeti de vardı.
- [ ] Babam raporlu bir müşteri için "son iki haftanın pazarlama raporunu hazırla" dedi.
- [ ] Portal rakamlarını (sahibinden / my-remax görüntülenme, favori) kendisi yazdı, rapor bunlarla güncellendi.
- [ ] Rapor biçimi babamın müşteriye gönderdiği PDF raporlara benziyor mu? Neyi eksik buldu? ____
- [ ] Bilinen eksik: önceki raporları (`PAZARLAMA RAPORLARI/<müşteri>/`) göremiyor, çünkü klasör listesi yalnızca müşteri klasöründen gidiyor. Düzeltilecek.
- [ ] Raporu PDF olarak isteyecek mi? (Şu an yalnızca md/txt/html kaydediliyor.)

## 4. Video (şu an yalnızca plan)
Video düzenleme Faz 5'te gelecek (ffmpeg ile, uygulamanın kendisi yapacak). Şu an yapay zeka videoyu izleyemiyor ve kesemiyor; bu gece dürüstçe "kesemem" dedi ve 30 saniyelik Reels planı yazdı (saniye aralıkları, alt yazılar, açıklama metni, etiketler).
- [ ] Babam bir video için Reels planı istedi. Plan işine yarar mı, yoksa doğrudan bitmiş video mu bekliyor?
- [ ] Babamın videoları nasıl düzenlediğini sor: hangi program, hangi platform (Reels, hikaye, YouTube), ne kadar sürüyor, hep aynı kalıpta mı (yazı altta, ilk 5 saniye...)? Faz 5 şablonları buna göre seçilecek.
- [ ] Örnek: klasörlerde "yazı altta, ilk 5 saniye" adlı bitmiş videolar var. Bunun babamın standart şablonu olup olmadığını sor.

## 5. Yapay zeka geçişi (Faz 2)
Gerçek kotayı bitirmeden denemek için ayrı portta, ayrı veri klasörüyle (PROGRESS.md → "Geçişi elle nasıl denersin").
- [ ] `EMLAK_FAKE_QUOTA=agy` ile açtık; babam mesaj yazdı. Ortada "Gemini'nin hakkı 1 Ocak'a kadar doldu, ChatGPT ile devam ediyoruz." notu çıktı. Babam bu cümleyi anladı mı?
- [ ] ChatGPT önceki mesajlarda konuşulan evi biliyordu.
- [ ] `EMLAK_FAKE_QUOTA=agy,codex,grok` ile "İsteğiniz kaydedildi" ve "Tekrar dene" düğmesi çıktı.
- [ ] Wi-Fi kapatıldı, mesaj gönderildi: "İnternet bağlantısı yok" çıktı; menüde hiçbir yapay zeka "hakkı doldu" olmadı. Wi-Fi açılınca normal devam etti.
- [ ] Ekranda hiçbir yerde `durum`, `{`, `"konu"` gibi teknik yazı görünmedi.

## 6. Ayarlar ve hesaplar
- [ ] Babam Ayarlar'a girip hangi hesapların bağlı olduğunu gördü.
- [ ] (Gerekirse) giriş penceresini birlikte açtık. Çıkış yapmayı denemiyoruz.

## 7. İlan girme (sahibinden.com, MyRemax): babamdan öğrenilecekler
- [ ] Bir ilanı şu an nasıl giriyor? İzle ve not al: önce MyRemax mı, sahibinden mi; kaç dakika sürüyor; en çok neresi zor (fotoğraf yükleme, adres/mahalle seçimi, açıklama, fiyat)?
- [ ] sahibinden hesabı bireysel mi, ofisin kurumsal (mağaza) hesabı mı? İlanları kim giriyor, broker mı babam mı?
- [ ] MyRemax'a girilen ilan sahibinden'e ya da remax.com.tr'ye kendiliğinden düşüyor mu? Ofise sor. Düşüyorsa yalnızca MyRemax'a girmek yeter.
- [ ] Ofisin kullandığı bir emlak yazılımı ya da sahibinden "ilan aktarımı" var mı?
- [ ] Giriş yaparken SMS kodu, doğrulama resmi (CAPTCHA) çıkıyor mu?
- [ ] "Alan alan kopyala" düğmeli yardımcı mod işine yarar mı? Kâğıt üzerinde göster ve tepkisini not al.

## Notlar (babamın istekleri, takıldığı yerler)
-
-
-
