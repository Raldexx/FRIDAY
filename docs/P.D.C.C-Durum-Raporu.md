# P.D.C.C. (FRIDAY) — Durum Raporu

> Güncelleme: 24 Aralık 2026 · Mevcut yayın: 4.8.0 · Geliştirme dalı: 4.9 → hedef: 5.0 (P.D.C.C.)

Bu dosya projenin nerede olduğunu, neyin iyi neyin eksik olduğunu ve sırada ne olduğunu tek yerde toplar.
**+** işareti artı yönleri, **−** işareti eksik veya riskli yönleri gösterir.

---

## 1. Güncel özet

- **Yayımlanmış sürüm 4.8.0.** 4.9 geliştirmesi `codex/4.9-settings-backup` dalında sürüyor.
- 4.4–4.8 yol haritasındaki özellikler tamamlandı. 4.8; oyun algılama, oyun sırasında metrik geçmişi, son 10 oyun raporu, GPU ölçümü, net kutular ve AI görsel büyütmeyi içeriyor. FPS ve frametime 5.x'e bırakıldı.
- Açık GitHub issue taramasında kayıtlı açık issue bulunmadı. Bu, uygulamanın hatasız olduğunun kanıtı değil; 4.9'un ilk işi 4.8 için hedefli stabilizasyon ve Windows doğrulaması olacak.
- **4.9 ilerlemesi:** Ayarları JSON olarak dışa aktarma ve geri yükleme eklendi; özel arka plan resmi yedeğe katılıyor, Spotify kimlik bilgileri katılmıyor. Frontend testleri 210/210, Rust testleri 116/116 geçti; Windows release `.exe` ve NSIS kurulum paketi üretildi. MSI paketleme Windows Installer servis erişimi nedeniyle tamamlanamadı.
- **4.9’da kalanlar:** stabilizasyon ve uygulama içi elle doğrulama, Tauri otomatik güncellemesi, 4.8 → 4.9 ve temiz kurulum kontrolleri, sürüm dokümantasyonu.
- Aşağıdaki 4.3–4.5.1 notları tarihsel teslim kayıtlarıdır; o bölümlerdeki eski eksik listeleri güncel durum sayılmamalıdır.

---

## 2. Şimdiye kadar yapılanlar

### Adım 1 — Arayüz bölme
- **+** `App.tsx` 1166 satırdan 568 satıra indi.
- **+** Çeviriler `src/i18n/` altında (en, tr, es ayrı dosyalar), modallar `components/modals/` altında, hook'lar `hooks/` altında, tema `lib/theme.ts` içinde.
- **+** Eski kodun her satırının yeni dosyalarda durduğu satır satır karşılaştırıldı, davranış değişmedi.
- **−** `App.tsx` hâlâ 568 satır: ayarlar, eylemler, changelog ve grafik modalları ana dosyanın içinde.
- **−** `system.ts` (tipler, ayarlar ve ana hook bir arada) hâlâ büyük.

### Adım 2 — Rust kodunu bölme
- **+** 797 satırlık `commands.rs` yerine 9 modül: `metrics`, `process_icon`, `spotify`, `system_info`, `system_actions`, `files`, `active_window`, `auto_mode`, `weather`.
- **+** Komut isimleri aynı kaldı, arayüz fark etmedi.
- **+** Derleme uyarısız, mevcut 11 test geçti.
- **−** `#[cfg(windows)]` fonksiyonları (ikon çıkarma, aktif pencere, Spotify başlığı okuma) olduğu gibi taşındı ama Linux'ta derlenemedi. Windows derlemesi senin makinende gerekli.

### Adım 3 — Kalıcı depolama
- **+** Ayarlar ve notlar artık `settings.json`, `notes.json`, `secrets.json` olarak uygulama veri klasöründe.
- **+** Atomik yazma (önce geçici dosya, sonra yer değiştirme), `schema_version`, bozuk dosyayı silmeden kenara alma, daha yeni sürümün dosyasına dokunmama.
- **+** İlk açılışta eski `localStorage` verisi taşınıyor. Eski kayıt ancak Rust yazmayı onaylayınca siliniyor, veri iki yere bölünmüyor.
- **+** Dosya adı sabit üç isimle sınırlı, yol hilesi (`../`) mümkün değil. 5 MB yazma sınırı.
- **−** Taşıma gerçek eski verilerle henüz denenmedi, sadece sahte verilerle (7 senaryo).
- **−** OpenAI anahtarı hâlâ düz metin olarak saklanıyor (gizli Translator kartı için). DeepL işi gelince yeniden ele alınmalı.

### Adım 4 — Metrics Engine
- **+** Ölçüm döngüsü arayüzden Rust'a taşındı: arka plan iş parçacığı, mod başına aralık (eco 5 sn, normal 1 sn, turbo 0,5 sn), gizliyken en fazla 5 sn'de bir.
- **+** Son 3600 örnek (yaklaşık 1 saat) halka tamponda. 4.4'teki Hardware Insights bunun üstüne kurulacak.
- **+** Pencere açılınca son 60 örnek tek seferde geliyor, grafikler boş başlamıyor. Pencere gizliyken arayüz boşuna güncellenmiyor.
- **+** Mod değişince bekleme anında kesiliyor, değişiklik kaybolmuyor (zamanlama testleri var).
- **−** Pencere gizliyken artık Rust 5 sn'de bir ölçüyor (eskiden sıfırdı). Maliyeti çok küçük ama sıfır değil. Linux'ta bir örnek yaklaşık 0,12 ms sürdü, Windows'ta disk ve sıcaklık okuma daha pahalı olabilir.
- **−** Process listesi, hava durumu ve Spotify hâlâ arayüzden `setInterval` ile çekiliyor, motora taşınmadı.
- **+** MD'deki performans hedefleri Windows'ta ölçüldü ve tutuyor (eco: CPU %0–1, ~85 MB; açılış 2 sn altı). Ayrıntı `P.D.C.C.md` Bölüm 5'te.

### Adım 5 — Hata türü ve log
- **+** Tek tip `AppError`: dışarıya hata dönen 9 komut aynı türü kullanıyor. Arayüze giden mesaj aynı kaldı.
- **+** Log: `%APPDATA%\com.raldexx.friday\logs\friday.log`. 512 KB'ı geçince döner, 2 yedek, toplam tavan yaklaşık 1,5 MB. Çökmeler (panic) de yazılıyor. Notlar, ayarlar ve anahtarlar loga girmiyor.
- **+** Arayüz hataları da loga düşüyor. Tekrar eden hata 5 dakikada bir yazılıyor, bir dakikada en fazla 60 mesaj kabul ediliyor.
- **−** `system_action` (kapat, yeniden başlat, uyku) içinde `spawn().ok()` hataları sessizce yutuyor. Windows kodu olduğu için dokunmadım.
- **−** Render hatasında hâlâ beyaz ekran çıkıyor ("bir şeyler ters gitti" ekranı yok).
- **−** Okunamayan sensör zaten `N/A` gösteriyordu, ama GPU grafiği sıcaklık yokken sıfırda düz çizgi çiziyor.

### Adım 6 — Güvenlik
- **+** Kullanılmayan izinler kalktı: `shell:allow-open`, `shell:allow-execute`, pencere oluşturma, `show`, `set-focus`. Shell eklentisi hiçbir yerde kullanılmıyordu, `lib.rs`'ten çıkarıldı.
- **+** CSP açıldı (üretim ve geliştirme için ayrı): yalnızca kendi script'lerine izin var, uzak script, frame ve ağ isteği engelli.
- **+** `index.html`'deki satır içi stil CSS dosyasına taşındı (Tauri'nin CSP'ye hash eklemesi `'unsafe-inline'`'ı etkisiz bırakırdı).
- **+** Sahte veri sadece Vite geliştirme sunucusunda çalışıyor, paketlenmiş uygulamada çalışamaz.
- **+** Doğrulama: `cargo` izin adlarını ve config'i doğruluyor (sahte izinle kontrol edildi). Headless Chromium'da üretim CSP'siyle uygulamada gezildi: 0 ihlal. Dedektörün çalıştığı bilerek yapılan ihlalle gösterildi. Geliştirme CSP'si Vite ile 0 ihlal verdi.
- **−** Gerçek WebView2'de `ipc:` şeması denenemedi. CSP yüzünden veriler boş gelirse geçici olarak `"csp": null` yapıp ayırt etmek gerekir.
- **−** `tauri-plugin-shell` hâlâ `Cargo.toml` ve `package.json`'da duruyor (kullanılmıyor). Elle silmek temizlik olur.
- **+** `src/vite-env.d.ts` eklendi (TypeScript'in `import.meta.env`'i tanıması için).

### Adım 7 — Test, CI, doküman
- **+** Arayüz test aracı olarak Vitest eklendi (`npm test`). 25 test: yardımcı fonksiyonlar, log tekrar sınırı, depolama katmanı. Depolama testleri eski `localStorage` verisinin taşınmasını kapsıyor: yazma onaylanmadan eski kayıt silinmiyor, yazma başarısız olursa veri `localStorage`'da kalıyor, aynı isme yazılanlar sırayla gidiyor.
- **+** Testlerin gerçekten bir şey yakaladığını kontrol ettim: depolama kodunu bilerek bozdum (eski kaydı onaydan önce silmek, yazma sırasını kaldırmak), ilgili testler kırmızıya döndü.
- **+** `ci.yml` genişledi: arayüz testi, Rust testi (Linux) ve yeni bir **Windows derleme kontrolü**. Proje yalnızca Windows için olduğu halde eski CI hiç Windows'ta derlemiyordu, yani `#[cfg(windows)]` kodu (tray, ikon çıkarma, aktif pencere, Spotify başlığı) hiç derlenmiyordu.
- **+** README'nin "Continuous Integration" bölümü gerçek iş akışlarını anlatıyor, "Tests" bölümü eklendi.
- **+** Uygulama içi changelog'a v4.3.0 girişi eklendi (EN / TR / ES).
- **−** Sürüm numarası yayın anında `4.4.0` yapılacak (`package.json`, `Cargo.toml`, `tauri.conf.json`, `App.tsx`'teki "v4.2" yazısı).
- **−** Windows CI işinin ilk çalışmasında, adım 2'de taşınan ama hiç derlenmemiş Windows kodundan hata çıkabilir. Bu beklenen bir şey, işin amacı da bu.
- **−** Rust testleri Windows'ta çalıştırılmıyor, yalnızca Linux'ta. Tauri bağımlılığı olan test programları Windows'ta bazen başlamıyor, bu yüzden Windows tarafında sadece derleme kontrolü var.
- **−** `src-tauri/src/commands.rs` (797 satır) adım 2'den kalan eski dosya. `lib.rs` onu kullanmıyor, kod ölü. Silinmeli (`git rm src-tauri/src/commands.rs`), zip dosya silemediği için elle.

### 4.4 — Hardware Insights + Smart Notifications (tamamlandı, Windows'ta denendi)
- **+** **Insights:** alt sıradaki yeni "Insights" düğmesi bir pencere açar. Son 5 / 15 / 60 dakikanın CPU, RAM, CPU sıcaklığı, GPU sıcaklığı ve indirme hızı için en düşük / ortalama / en yüksek değerini ve küçük bir grafiği gösterir. Veri Metrics Engine'in zaten tuttuğu geçmişten gelir, ek ölçüm yapılmaz (`insights.rs`).
- **+** Okunamayan sensör sıfır gibi çizilmez, "Veri yok" yazar (çizgi kopuk gösterilir).
- **+** **Akıllı bildirimler:** CPU, RAM, disk ve sıcaklık için ayrı açma/kapama ve eşik. Değer eşiğin üstünde belirli süre (varsayılan 30 sn) kalırsa Windows bildirimi gelir, aynı uyarı bekleme süresi (varsayılan 10 dk) dolmadan tekrarlanmaz. Takip Rust'ta (`alerts.rs`) yapılır, bu yüzden pencere tepsideyken de çalışır.
- **+** Genel anahtar varsayılan olarak **kapalı**, kimse habersiz bildirimle karşılaşmaz. "Deneme bildirimi gönder" düğmesi var.
- **+** Bildirim metinleri EN / TR / ES.
- **+** Yeni test: Rust 24, arayüz 17. Uyarı kurallarını bilerek bozunca ilgili testler kırmızıya döndü.
- **−** **GPU kullanım yüzdesi yok**, yalnızca GPU sıcaklığı (okunabiliyorsa). Kullanım yüzdesi Windows'a özel ölçüm kodu istiyor, denenemeden yazmadım. 4.4.1 olarak ayrı yapılabilir.
- **−** Yeni bağımlılık: `tauri-plugin-notification` (resmi Tauri eklentisi). `Cargo.toml` ve `Cargo.lock` değişti, `ELLE-KOPYALA` klasöründe.
- **+** Windows'ta denendi, hepsi geçti. Bildirimler Odak Yardımı / Rahatsız Etme açıksa gizlenebilir, `tauri dev` ile çalışırken "PowerShell" adıyla görünebilir.
- **+** Performans ölçümünde iki sorun bulunup çözüldü: tepsiye gizliyken sayfanın yoklamaya devam etmesi (pencere görünürlüğünü artık Rust bildiriyor) ve normal modda 100 grafik çubuğunun her saniye animasyon yapması (ana ekranda ~%8 CPU, şimdi %1–4). Ölçümler `P.D.C.C.md` Bölüm 5'te.
- **+** 4.3 ile 4.4 tek sürüm olarak (`4.4.0`) yayınlanacak. Uygulama içi changelog tek girişte birleştirildi.

### 4.5 — Custom Dashboard (tamamlandı, Windows'ta denendi)
- **+** Ana ekranda profil satırı ve **Customize** düğmesi. Üç hazır profil: **Standard** (eski ekranın birebir aynısı), **Minimal** (CPU, RAM, Spotify), **Monitor** (CPU, RAM, GPU, Ağ, Disk, İşlemler). Kendi profillerini ekleyebilir, adlandırabilir ve silebilirsin (en fazla 12).
- **+** Düzenleme modunda kartlar sürüklenip yer değiştirir, düğmelerle öne/sona alınır, yarım/tam genişlik yapılır, gizlenir. Gizlenenler panelden geri eklenir. Hazır profiller için "Varsayılana dön" düğmesi var (iki adımlı onay).
- **+** Düzen `settings.json` içinde saklanır, bozuk veya eksik kayıt otomatik onarılır, yeni bir kart eklenirse eski kayıtlarda sonda görünür.
- **+** Sürükleme için ek kütüphane yok, fare olaylarıyla yazıldı. Animasyonlar yalnızca düzenleme modunda çalışır, normal kullanımda ek yük yok.
- **+** Büyük sayılar kartın genişliğine göre küçülür, hızlı bir ağ hızı artık Network kartını uzatıp düzeni bozmuyor.
- **+** Spotify durunca sanatçı adının ekranda kalması düzeltildi.
- **+** Yeni test: 38 (düzen mantığı 25, ızgara ve kontrollerin çizimi ile çeviriler 10, sayı boyutu 3). Arayüzde toplam 80 test var.
- **−** Network kartının renk sorunu 4.5.1'de düzeltildi (aşağıda "Küçük açık işler").

### 4.5.1 — Hata düzeltme turu
- **+** Network kartı artık hız sayısını yüzde sanıp boyamıyor (`MetricCard` `colorize` seçeneği).
- **+** GPU kartı ve grafiği, sıcaklık okunamayınca düz çizgi yerine "Veri yok" yazıyor.
- **+** Yeniden başlat / kapat / uyku / Görev Yöneticisi başlatılamazsa hata arayüzde gösterilir ve loga yazılır (eskiden `spawn().ok()` ile yutuluyordu). Yeniden başlat ve kapat için `window.confirm` yerine arayüz içinde ikinci dokunuşla onay.
- **+** Çizim hatasında beyaz ekran yerine "Yeniden yükle" ekranı (EN/TR/ES), hata loga yazılır.
- **+** `build.yml` yalnızca Windows üretir, release metni düzeltildi. README ve `SECURITY.md` güncellendi.
- **+** Yeni test: arayüzde 11 (toplam 91), Rust'ta 3 (toplam 68). Testler bilerek kod bozularak denendi, kırmızıya döndü.
- **−** Windows'a özel kod (`system_actions.rs` içindeki `cfg(windows)` kolları) ve çökme ekranının görünümü Linux'ta denenemedi; Windows'ta elle denenmeli.

---

## 3. Projenin genel artıları (+)

- **+** Tamamen yerel çalışıyor: telemetri yok, kişisel veri dışarı gitmiyor (tek istisna hava durumu için wttr.in'e giden IP).
- **+** Rust tarafı modüler ve testli: 64 birim test geçiyor, derleme uyarısız. Arayüzde de 42 test var.
- **+** Veri saklama güvenli ve sürümlü, bozuk dosya uygulamayı çökertmiyor.
- **+** Üç dil desteği (EN, TR, ES), performans modları, otomatik mod algılama.
- **+** Spotify için PKCE ile Web API girişi (8 test), ağır bir bağımlılık eklemeden.
- **+** Log, hata türü ve CSP ile "bir şey ters giderse neden" sorusunun cevabı artık dosyada.

## 4. Projenin genel eksileri (−)

**Doğrulanmamış olanlar**
- **+** Windows'ta çalıştırıldı ve CI'daki Windows derleme işi yeşil.

**Kod borcu**
- **−** `winapi` crate'i eski, Microsoft'un `windows` crate'ine geçiş yapılmadı (yeni kod onu kullanacak, eski kod dokunuldukça taşınacak).
- **−** Paket 585 KB, kod bölme (code splitting) yok, Vite uyarı veriyor.
- **−** `App.tsx` ve `system.ts` hâlâ büyük.

**Kalan ürün işleri (4.9 / 5.x)**
- **+** Hardware Insights, Smart Notifications, Custom Dashboard, Application Manager, Storage Analyzer, Automation Profiles ve Gaming Mode 4.4–4.8 aralığında tamamlandı.
- **+** Ayarları dışa/içe aktarma 4.9 kapsamında eklendi ve test/build kontrollerinden geçti.
- **−** Tauri otomatik güncellemesi henüz kurulup denenmedi; 4.9 kapsamında.
- **−** FPS/frametime takibi 5.x'e ertelendi (Windows'ta zor).
- **−** GPU ve CPU sıcaklığı donanıma ve izne bağlı, bazı bilgisayarlarda hiç okunamayacak.

**İsimlendirme ve doküman**
- **−** Eski isim kalıntıları: paket adı `jarvis-v3-1`, crate `jarvis` / `jarvis_lib`, `index.html` başlığı `JARVIS`, pencere başlığı `F.R.I.D.A.Y.`, `SECURITY.md` hâlâ "JARVIS" ve "3.x" diyor.
- **−** README "cross-platform" diyor, karar Windows-only. `build.yml` hâlâ macOS ve Linux için de paket üretiyor.
- **−** 5.0'da uygulama kimliği (`com.raldexx.friday`) değişirse kullanıcı veri klasörü değişir, veri taşıma kodu gerekir (karar bekliyor).

---

## 5. Yapılacaklar

### 4.3'ü bitirmek için
1. Yok. Windows testi ve performans ölçümü yapıldı. Kalanlar: `4.4.0` sürüm numarası, yayın, açık Dependabot PR'ları.
2. Testten sonra: ölçülen rakamlarla performans hedeflerini güncelle, sürüm numarasını 4.3.0 yap.

### Küçük açık işler
4.5.1 ile kapatıldı: `commands.rs` (zaten silinmişti), `system_action` hataları (artık arayüze döner ve loga yazılır), render hatası için "yeniden yükle" ekranı, GPU grafiğinde "veri yok", Network kartı rengi, `build.yml` Windows-only, README ve `SECURITY.md`.
- **Elle yapılacak:** `tauri-plugin-shell` satırlarını silmek (`Cargo.toml`, `package.json`) ve üç dosyadaki sürümü `4.5.1` yapmak.
- `index.html` ve sürüm tablosundaki eski isimler hâlâ duruyor (5.0 listesinde).
- 4.5.1'de görülüp bilerek bırakılan üç madde 4.6.1 turuna yazıldı (`P.D.C.C.md`).

### Sonraki sürümler
| Sürüm | İçerik |
|---|---|
| 4.6 | Application Manager + Storage Analyzer |
| 4.6.1 | Hata düzeltme turu (Spotify paneli tutarlılığı, zamanlayıcı uyarısı, `system_action` çıkış kodu) |
| 4.7 | Automation Profiles + Özel Tema (resim arka plan, şarkı / program / saat koşulları) |
| 4.8 | Gaming Mode (FPS hariç) |
| 4.9 | Stabilizasyon, otomatik güncelleme, ayar yedekleme |
| 5.0 | Rebranding (rename listesi, kimlik kararı, veri taşıma) |
| 5.1 | Donanım detayı: GPU kullanımı, GPU / CPU sıcaklığı, RAM MHz, Sıcaklık profili |
| 5.x | RAM Cleaner entegrasyonu, FPS takibi, plugin sistemi |

---

## 6. 4.9 stabilizasyonu için Windows kontrol listesi

1. **Açılış ve veri taşıma:** eski sürümü kullanmış bir bilgisayarda yeni sürümü aç. Notlar ve ayarlar aynen gelmeli. `%APPDATA%\com.raldexx.friday` içinde `settings.json`, `notes.json` oluşmalı.
2. **Not kalıcılığı:** not ekle, uygulamayı kapatıp aç, not durmalı.
3. **Log:** `logs\friday.log` oluşmalı, ilk satırda "started, version ..." yazmalı.
4. **Performans modları:** eco / normal / turbo geçişinde grafik hızı değişmeli.
5. **Gizle ve geri aç:** pencereyi tepsiye gizleyip açınca grafikler dolu gelmeli.
6. **Veriler:** CPU, RAM, ağ değerleri ekranda görünmeli. **Ekran boş kalırsa** önce CSP'den şüphelen: `tauri.conf.json`'da `"csp": null` yapıp tekrar dene.
7. **Spotify:** yanlış Client ID ile giriş dene. Hata arayüzde eskisi gibi görünmeli ve loga da düşmeli.
8. **Eylemler:** klasör seçici, dosya sıralama, kapat/yeniden başlat/uyku çalışıyor mu.
9. **Ölçüm:** Görev Yöneticisi'nde boştayken ve gizliyken CPU ve bellek kullanımını not et (MD'deki hedeflerle karşılaştırmak için).
10. **CI:** değişiklikleri GitHub'a gönderince Actions sekmesinde üç işi kontrol et: Frontend build, Rust backend check, Rust Windows check. Windows işi kırmızı olursa log'u bana ilet.
11. **Testler:** `npm test` yerelde yeşil çıkmalı.
12. **Ayar yedeği:** Ayarları dışa aktar, özel tema resmi varsa başka dosya adıyla geri yükle; profiller ve diğer tercihler korunmalı. Geçersiz JSON yedeği yüklenmemeli.
13. **Otomatik güncelleme:** Tauri updater eklendikten sonra imzalı 4.8 → 4.9 güncellemesini ve temiz kurulumu doğrula.

---

## 7. Karar bekleyenler

- **5.0'da uygulama kimliği:** değiştirmeyip eski veriyi korumak mı, değiştirip veri taşıma kodu yazmak mı?
- **Gizliyken ölçüm aralığı:** 5 sn yeterli mi, yoksa 10 sn gibi büyütelim mi? (Windows ölçümünden sonra karar verilebilir.)
- **Windows-only kararı ve `build.yml`:** macOS / Linux paketleri çıkarılsın mı, README'deki "cross-platform" ifadeleri ne zaman düzeltilsin?
