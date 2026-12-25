---

project: P.D.C.C.  
codename: FRIDAY  
type: Desktop Application  
status: In Development  
current_version: 4.8.0  
next_version: 4.9.0 (geliştirme sürümü)  
target_version: 5.0  
platform: Windows (only)  
stack:

- Rust
    
- Tauri 2
    
- React
    
- TypeScript
    

---

# P.D.C.C. — Personal Desktop Control Center

> Your Desktop. Under Control.

## 1. Project Vision

P.D.C.C. (Personal Desktop Control Center), kullanıcıların bilgisayarlarını tek bir merkezden yönetmelerini, izlemelerini ve kişiselleştirmelerini sağlayan modern bir masaüstü kontrol merkezidir.

Proje, mevcut FRIDAY uygulamasının geliştirilmesiyle ortaya çıkacak ve 5.0 sürümüyle birlikte yeni kimliğine kavuşacaktır.

### Core Principles

- **Performance:** Minimum kaynak tüketimi (ölçülebilir hedefler için bkz. Bölüm 4).
    
- **Modularity:** Birbirinden bağımsız ve geliştirilebilir modüller.
    
- **Customization:** Kullanıcının kendi deneyimini oluşturabilmesi.
    
- **Usability:** Sade, anlaşılır ve modern arayüz.
    
- **Reliability:** Kararlı ve güvenilir çalışma.
    
- **Privacy:** Tüm veri yerelde kalır. Telemetri yok, kullanıcı verisi dışarı gönderilmez.
    

### Platform Decision

P.D.C.C. **yalnızca Windows** için geliştirilir. Hardware Insights, Gaming Mode ve Application Manager gibi modüller Windows'a özel sistem erişimi gerektirir. README ve uygulama içi metinlerdeki "cross-platform" ifadeleri bu karara göre düzeltilecektir.

---

# 2. Current State (4.2.0)

Yol haritasına başlamadan önce kodun bugünkü durumu:

- `App.tsx` ≈ 1170 satır, `store/system.ts` ≈ 800 satır, `commands.rs` ≈ 800 satır. Çoğu mantık tek dosyada.
- Kullanıcı verisi (notlar, ayarlar) `localStorage` içinde tutuluyor.
- Her modül kendi veri çekme döngüsünü kurma eğiliminde. Ortak bir ölçüm katmanı yok.
- Güvenlik ayarı (`csp`) kapalı (`null`).
- Eski isim kalıntıları: paket adı `jarvis-v3-1`, crate adı `jarvis` / `jarvis_lib`, pencere başlığı `F.R.I.D.A.Y.`.
- Rust tarafında eski `winapi` crate'i kullanılıyor.
- Dil desteği mevcut: EN / TR / ES.

Bu tablo 4.3 sürümünün neden "temel sürümü" olduğunu açıklar: yeni modüller bu zeminin üzerine kurulursa kod yönetilemez hale gelir.

---

# 3. Development Roadmap

## Phase 1 — FRIDAY 4.x

**Goal:** Mevcut uygulamanın özelliklerini geliştirmek ve P.D.C.C. için sağlam bir altyapı hazırlamak.

### 4.3 — Foundation (yeni özellik yok)

**Durum (12 Aralık 2026):** Tamamlandı. Yedi adımın yedisi de yazıldı, Windows'ta denendi (eski verinin taşınması dahil), CI yeşil ve performans ölçüldü (Bölüm 5). 4.4 ile birlikte `4.4.0` olarak yayınlanacak.

| Başlık | Durum |
|---|---|
| Kod bölme | Yazıldı (`App.tsx` 1166 → 568 satır, `commands.rs` 9 modüle bölündü; `system.ts` hâlâ büyük) |
| Metrics Engine | Yazıldı (Rust döngüsü, halka tampon, mod başına aralık) |
| Kalıcı Depolama | Tamamlandı (JSON, `schema_version`, `localStorage` taşıma); gerçek eski veriyle Windows'ta denendi |
| Hata Yönetimi ve Kayıt | Tamamlandı (`AppError`, dönen log dosyası, GPU grafiğinde "veri yok" durumu, render hatasında "yeniden yükle" ekranı) |
| Güvenlik | Tamamlandı (CSP ve izin daraltma); gerçek WebView2'de denendi, veriler normal geliyor |
| Altyapı: `windows` crate | Yeni Windows kodu yazılmadığı için henüz kullanılmadı; eski `winapi` kodu dokunuldukça taşınacak |
| Altyapı: testler | Yazıldı (Rust 40, arayüz 25 test; arayüz için Vitest) |
| Altyapı: CI | Yazıldı (`ci.yml`: arayüz testi + derleme, Rust testi, Windows derleme kontrolü) |
| Altyapı: performans ölçümü | Tamamlandı (Bölüm 5, "Measured Performance") |

**Goal:** Kodu toparlamak. Kullanıcının göreceği tek fark uygulamanın daha stabil ve hafif çalışması olmalı.

- **Kod bölme**
    - `App.tsx`, `system.ts` ve `commands.rs` dosyalarının modüllere ayrılması
    - Her modül için ayrı klasör (Rust ve frontend tarafında aynı isimlendirme)
    
- **Metrics Engine (ölçüm merkezi)**
    - Rust tarafında tek bir ölçüm döngüsü
    - CPU, RAM, disk, sıcaklık, ağ verisini tek yerden toplar
    - Geçmiş veriyi sınırlı bir halka tamponda (ring buffer) tutar
    - Diğer tüm modüller veriyi buradan okur, kendi ölçümünü yapmaz
    - Performans modları (eco / normal / turbo) bu katman üzerinden çalışır
    
- **Kalıcı Depolama**
    - `localStorage` yerine Rust tarafında JSON dosyası ile depolama (karar verildi: JSON, basit ve yeterli; geçmiş veri çok büyürse SQLite 5.x'te değerlendirilir)
    - Sürümlü ayar dosyası (`schema_version` alanı ile)
    - Mevcut `localStorage` verisinin ilk açılışta yeni sisteme taşınması
    
- **Hata Yönetimi ve Kayıt**
    - Tek tip hata türü
    - Dosyaya yazılan log (boyut sınırlı, otomatik döner)
    - Okunamayan sensör için "veri yok" durumunun arayüzde düzgün gösterilmesi
    
- **Güvenlik**
    - `csp` ayarının açılması ve gerekli izinlerin daraltılması
    - Tauri capability dosyasının gözden geçirilmesi
    
- **Altyapı**
    - `winapi` kullanımının planlı şekilde resmi `windows` crate'ine taşınması (yeni yazılan kod `windows` crate ile yazılır)
    - Temel birim testleri (ölçüm hesapları, ayar dosyası, veri taşıma)
    - Otomatik derleme (CI) kontrolü (Windows derlemesi dahil)
    - Başlangıç boş-durum kaynak tüketiminin ölçülüp Bölüm 4'teki hedeflerin gerçek rakamlarla güncellenmesi

**Done when:** Mevcut tüm özellikler eskisi gibi çalışır, kod yeni klasör yapısındadır, eski kullanıcı verisi kaybolmadan yeni depolamaya taşınır, performans hedefleri ölçülmüştür.

### 4.4 — Hardware Insights + Smart Notifications

**Durum (12 Aralık 2026):** Tamamlandı, Windows'ta denendi ve geçti. **Eksik:** GPU *kullanım yüzdesi* yok, yalnızca GPU sıcaklığı (okunabiliyorsa) var. Kullanım yüzdesi Windows'a özel bir ölçüm kodu (PDH sayaçları) gerektiriyor ve bunu Windows'ta deneyemeden yazmak riskli; 4.4.1 olarak ayrı yapılacak.

Aynı ölçüm verisini kullandıkları için birlikte yapılır.

- Hardware Insights
    
    - CPU kullanım geçmişi
        
    - RAM kullanım geçmişi
        
    - GPU kullanım takibi (donanım desteğine bağlı)
        
    - Sıcaklık takibi (okunabiliyorsa)
        
    - Donanım performans raporları
        
    
- Smart Notifications
    
    - CPU kullanım uyarıları
        
    - RAM kullanım uyarıları
        
    - Disk alanı uyarıları
        
    - Sıcaklık uyarıları
        
    - Özelleştirilebilir eşikler
        
    - Aynı uyarının art arda tekrarlanmaması (bekleme süresi)
        
    

### 4.5 — Custom Dashboard

**Durum (15 Aralık 2026):** Tamamlandı, Windows'ta denendi. Yarım / tam genişlik (pencere dar olduğu için yükseklik ayarı yok), sürükle-bırak (kendi yazdığımız fare olaylarıyla, ek kütüphane yok) ve düğmelerle taşıma, gizleme ve geri ekleme, üç hazır profil (Standard, Minimal, Monitor) ile kendi profiller, hazır profili ilk haline döndürme ve ayarlar dosyasında saklama var. Animasyonlar yalnızca düzenleme modunda çalışır.

- Sürükle-bırak kart sistemi
    
- Kart boyutlandırma
    
- Kart gizleme ve gösterme
    
- Birden fazla dashboard profili
    
- Dashboard düzeninin kalıcı depolamada saklanması
    

### 4.6 — Application Manager + Storage Analyzer

**Durum (18 Aralık 2026):** Kodlandı, Windows'ta denenmedi. Rust testleri ve arayüz testleri Linux'ta geçti; kayıt defteri (başlangıç uygulamaları), Explorer ile açma ve gerçek sürücü taraması Windows'ta denenecek. Sınırlar: Başlat Menüsü kısayolları taranır (Microsoft Store uygulamalarının bir kısmı çıkmayabilir). Tüm kullanıcılara ait başlangıç kayıtları yalnızca görüntülenir. Disk taraması yalnızca okur, boyutlar dosya boyutudur (diskte kapladığı yer değil).

- Application Manager
    
    - Çalışan uygulamaları listeleme
        
    - Uygulama başlatma
        
    - Son kullanılan uygulamalar
        
    - Başlangıç uygulamalarını görüntüleme
        
    - Başlangıç uygulamalarını açıp kapatma
        
    
- Storage Analyzer
    
    - Disk kullanım analizi
        
    - Klasör bazlı boyut gösterimi
        
    - Dosya türü dağılımı
        
    - Büyük dosyaları listeleme
        
    - Tarama işleminin arka planda çalışması ve iptal edilebilmesi
        
    

### 4.6.1 — Hata düzeltme turu (4.6'dan sonra)

**Not:** 4.5.1 turunda görülüp bilerek dokunulmayan üç madde. Yeni özellik yok.

**Durum (20 Aralık 2026): 4.7.1 olarak yapıldı** (sürüm 4.7.0 çıktığı için 4.6.1 adı kullanılmadı).

- **Spotify:** ayrıntı paneli artık ana kart gibi davranır, duraklatılmış şarkıda ad ve sanatçı gösterilmez ("Çalmıyor").
- **Zamanlayıcı:** süre dolunca uyarı pencerenin içinde gösterilir (`alert()` kalktı), sistem bildirimi izin varsa gider. Sayaç güncelleme fonksiyonunun içinde yan etki yapılması düzeltildi. Metinler EN/TR/ES (`timerUi`).
- **Hızlı eylemler kaldırıldı:** yeniden başlat, kapat, uyut ve Görev Yöneticisi düğmeleri, `system_actions.rs`, `system_action` komutu ve ilgili metinler silindi. Bu yüzden "çıkış kodu" maddesi de ortadan kalktı.
- **Bilinen, dokunulmadı:** geri sayımda Duraklat'tan sonra Başlat'a basınca süre baştan başlıyor (`startTimer`, geri sayım modunda her zaman `timerInput`'a dönüyor).

### 4.7 — Automation Profiles + Özel Tema

**Durum (19 Aralık 2026):** Kodlandı. Profil modeli, özel resim teması ve düzenleme arayüzü Windows'ta denendi. Koşulların kendiliğinden çalışması ve tray'deki profil listesi Windows'ta henüz denenmedi (tray kodu Linux'ta derlenemedi, Rust'taki saf kontroller ayrı testle geçti).

- **Profil:** kart düzeni + görünüm (açık/koyu, tema: yok, Madison, İcardi ya da kendi resim) + isteğe bağlı koşul + kendi Otomatik anahtarı (varsayılan kapalı). Hazır profiller: Standard, Minimal, Monitor, Work (09:00–18:00), Night (22:00–06:00, koyu). Gaming kodda var ama gizli, 4.8'de oyun algılamayla gösterilecek. Mevcut kurulumlara Work ve Night kendiliğinden eklenmez, Özelleştir panelinden eklenir.
- **Özel tema:** tek resim. Arayüz resmi küçültür (uzun kenar 1280, JPEG 0,85), Rust (`backgrounds.rs`) doğrular (en çok 2 MB, JPEG, dosya adını kendisi üretir) ve `backgrounds` klasörüne yazar. Renkler resimden çıkarılır (`customTheme.ts`), resim parlaksa koyulaştırma katmanı güçlenir, böylece yazı okunur kalır.
- **Koşullar:** saat aralığı (gece yarısını geçebilir), program (`.exe` adı, büyük/küçük harf fark etmez), şarkı/sanatçı (içerir). Listede üstteki profil kazanır. Kurallar `src/lib/automation.ts` içinde, izleme `src/hooks/useAutomation.ts` içinde. Program listesi yalnızca anahtarı açık bir program koşulu varsa, yaklaşık 3 saniyede bir paylaşılan işlem taramasından istenir.
- **Geçici profil:** koşulun gösterdiği profil kayıtlı aktif profilin üstüne hafızada konur, kayıtlı seçim değişmez. Koşul bitince kayıtlı profil görünür. Uygulama kapanıp açılınca geçici profilde takılı kalmaz.
- **Elle seçim:** profil düğmesi ya da tray ile seçilen profil otomatiği durdurur. Kilit, hangi koşulların tuttuğu değişince (biri başlayınca ya da bitince) açılır, süre sayacı yoktur.
- **Görünüm katmanı:** profilin görünümü kullanıcının kendi ayarlarının üstüne konur, ayarlar değişmez. "Koru" kullanıcının kendi ayarı demektir.
- **Tray:** sağ tık menüsünde profil listesi (`tray_profiles.rs`). Seçim pencereye `tray-profile` olayıyla bildirilir ve pencerede elle seçim gibi işlenir. Liste ve aktif profil değiştikçe pencere `tray_set_profiles` komutuyla menüyü günceller.
- **Sıfırla:** hazır bir profilin düzenini, görünümünü, koşulunu ve Otomatik anahtarını (kapalı) orijinaline döndürür, adı korur.
- **Sınırlar:** tek özel resim. Bulanıklık (`backdrop-filter`) eklenmedi. Gizliyken (pencere gizli ya da küçültülmüş) program koşulu için işlem listesi istenmez. Sanatçı temalarının şarkıyla otomatik değişmesi eskisi gibi ayrı çalışır, tek sistemde birleştirme 4.9'da.

**Fikir:** Bir profil artık yalnızca kart düzeni değil, görünümü de taşır. Kullanıcı kendi resmini arka plan yapar, uygulama o resme uyan renkleri seçer ve arayüzü resmin üstüne bugünkü sanatçı temaları gibi yerleştirir. Profiller koşula bağlanabilir: koşul gerçekleşince profil kendiliğinden devreye girer.

**Profiller**

- Gaming Profile, Work Profile, Night Profile (hazır)
    
- Kullanıcı tanımlı profiller
    
- Tray menüsünden hızlı profil değiştirme
    
- Bir profil şunları taşır: kart düzeni (4.5 dashboard profili), tema, arka plan resmi (varsa)
    

**Özel resim teması**

- Kullanıcı bir resim seçer, resim arka plan olur
    
- Resimden baskın renkler çıkarılır, vurgu ve yazı renkleri buna göre seçilir
    
- Yazı her zaman okunur kalmalı: resim çok açık ya da çok karışıksa uygulama kendi koyulaştırma katmanını ekler
    
- Arayüz (kartlar, modallar) resmin üstüne bugünkü sanatçı temalarındaki gibi oturur; bugünkü sanatçı teması aynı sistemin hazır bir örneği olur
    
- Resim yerelde kalır, hiçbir yere gönderilmez
    

**Koşullar (tetikleyiciler)**

- **Şarkı:** Spotify'da belirli bir şarkı ya da sanatçı çalınca (bugünkü sanatçıya göre otomatik tema değişiminin genel hali)
    
- **Program:** belirli bir `.exe` açılınca (örn. bir oyun) ve kapanınca
    
- **Saat:** belirli bir saat ya da aralıkta (örn. 12:00'yi geçince, gece saatleri)
    
- Koşul bitince önceki profile dönülür
    
- Birden fazla koşul aynı anda doğruysa hangisinin kazanacağı için açık bir öncelik sırası olur
    
- Elle seçilmiş profil, otomatik değişimi kilitleyebilir (bugünkü `manualLock` mantığı)
    

**Tasarım notları (başlamadan karar verilecek)**

- **Resmin saklanması:** `storage.rs` bugün yalnızca üç sabit dosya adını ve en çok 5 MB yazmayı kabul ediyor. Resim `settings.json` içine konmaz. Uygulama veri klasöründe ayrı bir `backgrounds/` klasörü gerekir, içe aktarırken resim küçültülüp kopyalanır, ayarlarda yalnızca dosya adı tutulur. Bu klasör için aynı güvenlik kuralları geçerli olmalı (yol dışına çıkamaz, boyut sınırı).
    
- **Performans:** resim önceden küçültülür. Bulanıklık (`backdrop-filter`) GPU maliyeti getirdiği için varsayılan kapalı ya da hafif tutulur. Eco modunda ağır efekt yok.
    
- **Program ve şarkı algılama:** çalışan programları izleyen parça Metrics Engine kuralına uymalı (kendi döngüsünü kurmaz). 4.8'deki oyun algılama aynı parçayı kullanacağı için tek kez yazılır.
    
- **Kullanıcı arayüzü:** koşul eklemek basit olmalı ("şu olunca → şu profil" satırları). Her koşul için EN/TR/ES metin ve klavye erişimi gerekir.
    

### 4.8 — Gaming Mode (FPS hariç)

- Oyun algılama (4.7'deki "program açılınca" koşuluyla aynı izleme parçasını kullanır)
    
- Oyun sırasında sistem takibi
    
- Oyun sonrası performans raporu
    
- Automation Profiles ile entegrasyon
    

> **Not:** FPS ve frametime takibi bu aşamadan çıkarıldı. Windows'ta güvenilir şekilde ölçmek için olay izleme (ETW) gibi ayrı ve zor bir altyapı gerekiyor. Bu özellik 5.x listesine ("Future Possibilities") taşındı.

### 4.9 — Final FRIDAY Release

**Goal:** P.D.C.C. dönüşümünden önce son FRIDAY sürümünü hazırlamak.

- Tüm yeni özelliklerin entegrasyonu
    
- Performans optimizasyonu
    
- Bellek kullanımının iyileştirilmesi
    
- Kritik hataların giderilmesi
    
- Kullanıcı arayüzü tutarlılığının sağlanması
    
- Genel testler
    
- Otomatik güncelleme sisteminin (Tauri updater) kurulması ve denenmesi
    
- Ayarları dışa / içe aktarma
    
- Sürüm dokümantasyonu

**İlerleme (24 Aralık 2026):** Ayarları JSON olarak dışa aktarma ve geri yükleme eklendi; özel arka plan resmi de yedeğe dahil, Spotify kimlik bilgileri hariç. Frontend testleri 210/210, Rust testleri 116/116 geçti. Windows release uygulaması ve NSIS kurulum paketi üretildi. MSI paketleme, makinede Windows Installer servisine erişilemediği için tamamlanamadı.

**Kalan işler:** Tauri otomatik güncellemesinin kurulup denenmesi, 4.8 → 4.9 güncelleme ve temiz kurulum kontrolleri, uygulama içinde yedek alıp geri yüklemenin elle doğrulanması, son sürüm dokümantasyonu.

---

**Durum (23 Aralık 2026): 4.8.0 olarak yapıldı.** Oyun algılama Rust'ta (`game.rs`), oyun sürerken 5 saatlik geçmiş, son 10 oyun raporu; GPU ölçümü (`gpu.rs`: PDH, DXGI, NVIDIA için NVML); net kutular; yapay zekâ ile büyütme (Real-ESRGAN, `public/models`, `onnxruntime-web`, CSP'de `wasm-unsafe-eval`). FPS ve frametime 5.x'e kaldı.

## Phase 2 — P.D.C.C. 5.0

**Goal:** FRIDAY'ın bağımsız bir yazılım markasına dönüşmesi.

### 5.0 — Rebranding

- FRIDAY isminin P.D.C.C. olarak değiştirilmesi
    
- Yeni logo tasarımı
    
- Yeni uygulama ikonları
    
- Yeni marka kimliği
    
- Yeni renk paleti
    
- Yeni açılış ekranı
    
- Uygulama içindeki eski isimlerin değiştirilmesi
    

#### Rename Checklist

Değiştirilmesi gereken yerler (hiçbiri atlanmamalı):

- `package.json` → `name`
    
- `Cargo.toml` → paket adı, `[lib]` adı, `[[bin]]` adı
    
- `tauri.conf.json` → `productName`, pencere `title`
    
- `README.md` ve `SECURITY.md`
    
- Uygulama içi metinler (EN / TR / ES çevirileri dahil)
    
- Tray menüsü ve bildirim başlıkları
    
- İkonlar ve kurulum dosyası adı
    
- GitHub repo adı, rozet (badge) bağlantıları, Release başlıkları
    

#### Identifier Decision

Uygulama kimliği (`com.raldexx.friday`) Windows'ta kullanıcı veri klasörünü belirler. Kimlik değişirse eski ayarlar ve notlar yeni uygulamada **görünmez**. İki seçenek vardır, 5.0 başlamadan biri seçilmelidir:

- **Seçenek A:** Kimliği hiç değiştirme. Veri taşıma gerekmez, ama kodda eski isim kalır.
    
- **Seçenek B:** Kimliği değiştir. İlk açılışta eski klasörü bulup verileri kopyalayan bir taşıma kodu yazılır ve test edilir.
    

### Interface Redesign

- Ana dashboard tasarımının yenilenmesi
    
- Navigasyon sisteminin iyileştirilmesi
    
- Modüllerin ortak tasarım diline geçirilmesi
    
- Animasyon ve geçişlerin iyileştirilmesi
    
- Responsive arayüz düzenlemeleri
    

### Architecture & Performance

- Modüler mimarinin son düzenlenmesi (4.3'te kurulan yapı üzerinden)
    
- Rust ve frontend arasındaki iletişimin iyileştirilmesi
    
- Gereksiz arka plan işlemlerinin azaltılması
    
- Hata yönetiminin geliştirilmesi
    
- Ayarların ve kullanıcı verilerinin korunması
    
- Eski FRIDAY sürümünden P.D.C.C. 5.0'a geçiş sisteminin hazırlanması
    

### Release Preparation

- Release build
    
- Temiz kurulum testleri
    
- Güncelleme testleri (4.9'dan 5.0'a otomatik güncelleme dahil)
    
- Eski kullanıcı verilerinin taşınması
    
- Kullanım dokümantasyonu
    
- GitHub Release hazırlanması
    
- P.D.C.C. 5.0 duyurusu
    

---

## Phase 3 — P.D.C.C. 5.x

**Goal:** P.D.C.C.'yi genişletilebilir bir masaüstü platformuna dönüştürmek.

### 5.1 — Donanım Detayı (5.0'dan sonra)

**Not:** GPU kullanım yüzdesi daha önce 4.4.1 olarak planlanmıştı. Karar: bu iş 5.0'dan sonraya alındı, 4.x'te yapılmayacak.

- GPU kullanım yüzdesi (Windows PDH sayaçları, üreticiden bağımsız yol düşünülüyor; ekran kartı markası önce öğrenilir)
    
- GPU sıcaklığı ve CPU sıcaklığı, geliştirilmiş okuma (bugün ikisi de makineye göre okunamayabiliyor, CPU sıcaklığı bazı makinelerde yönetici izni ister)
    
- RAM modüllerinin çalışma hızı (MHz)
    
- **CPU kutucuğuna tıklayınca açılan ekran:** bugün yalnızca tek satır sıcaklık var. Sıcaklığın kendi grafiği (Metrics Engine geçmişinden) ve ilgili donanım bilgileri eklenir. GPU ve RAM kutucuklarında da aynı mantıkta ayrıntı ekranı
    
- **Hazır "Sıcaklık" profili:** kullanıcı bu profili seçince kartların ana değeri kullanım yüzdesi yerine sıcaklık olur. Bunun için kart başına bir "hangi değeri göster" seçeneği gerekir
    
- Okunamayan değer her yerde hata değil "Veri yok" olarak gösterilir (mevcut kural)
    

**Açık soru:** "Sıcaklık" profilinde her kart için sıcaklık okunamayabilir (RAM ve ağ için genelde yok, disk için ayrı bir okuma gerekir). Öneri: profil yalnızca sıcaklığı olan kartları gösterir ya da olmayanlarda "Veri yok" yazar. Kullanıcı kararı bekliyor.

### Future Possibilities

- FPS ve frametime takibi (ETW tabanlı)
    
- Plugin / Extension System
    
- Gelişmiş otomasyon sistemi
    
- Dashboard paylaşımı
    
- Gelişmiş uygulama yönetimi
    
- Kullanıcı tarafından oluşturulabilen modüller
    
- Yeni sistem entegrasyonları
    
- RAM Cleaner modülünün entegrasyonu (5.0'dan sonra)
    
- Genel kısayol tuşu ile hızlı açma
    
- Ağ kullanımının uygulama bazında gösterilmesi
    

---

# 4. Version Strategy

|Version|Identity|Main Objective|
|---|---|---|
|4.0–4.2|FRIDAY|Mevcut uygulama (tamamlandı)|
|4.3|FRIDAY|Foundation: kod toparlama, Metrics Engine, depolama|
|4.4|FRIDAY|Hardware Insights + Smart Notifications|
|4.5|FRIDAY|Custom Dashboard|
|4.6|FRIDAY|Application Manager + Storage Analyzer|
|4.6.1|FRIDAY|Hata düzeltme turu (4.6'dan sonra)|
|4.7|FRIDAY|Automation Profiles + Özel Tema (resim arka plan, koşullar)|
|4.8|FRIDAY|Gaming Mode (FPS hariç)|
|4.9|FRIDAY|Stabilizasyon, ayar yedeği (dışa/içe aktarma), otomatik güncelleme|
|5.0|P.D.C.C.|Rebranding ve büyük dönüşüm|
|5.1|P.D.C.C.|Donanım detayı (GPU kullanımı, sıcaklıklar, RAM MHz, Sıcaklık profili)|
|5.2+|P.D.C.C.|Yeni özellikler ve genişletilebilirlik|

---

# 5. Technical Principles

P.D.C.C. geliştirilirken aşağıdaki teknik prensipler korunmalıdır:

- Rust tarafında mümkün olduğunca verimli sistem işlemleri.
    
- Frontend tarafında gereksiz render işlemlerinden kaçınma.
    
- Modüllerin birbirinden bağımsız geliştirilebilmesi.
    
- Tüm modüller ölçüm verisini Metrics Engine'den okur, kendi ölçüm döngüsünü kurmaz.
    
- Gereksiz API ve arka plan işlemlerinin önlenmesi.
    
- Kullanıcı verilerinin güvenli şekilde saklanması.
    
- Yeni özelliklerin mevcut sistemi bozmadan entegre edilmesi.
    
- Okunamayan donanım verisi (sensör yok, izin yok) hata değil, "veri yok" olarak ele alınır.
    

### Initial Performance Targets

Bunlar başlangıç hedefleridir. 4.3'te gerçek ölçüm yapılınca rakamlar güncellenecek.

- Boştayken (pencere açık, eco mod) CPU kullanımı: **%1'in altında**
    
- Boştayken bellek kullanımı: **150 MB'ın altında** (WebView dahil)
    
- Uygulama açılış süresi: **3 saniyenin altında**
    
- Hiçbir modül arayüzü kilitlememeli (ağır işler arka planda yapılır)

### Measured Performance (4.4.0, Windows, Görev Yöneticisi)

Hedefler başlangıç değerleriydi, aşağıdakiler gerçek ölçümler. CPU değerleri bir dakika boyunca görülen aralıktır.

| Durum | CPU | Bellek | Hedef |
|---|---|---|---|
| Pencere açık, eco mod, boşta | %0–1 | ~85 MB | Tutuyor |
| Pencere tepsiye gizli, eco mod | ~%0.5 | ~70 MB | Tutuyor |
| Pencere tepsiye gizli, normal mod, akıllı bildirimler açık | %1'in altı | ~70 MB | Tutuyor |
| Pencere açık, normal mod | %1–4 | ~180 MB (grafik düzeltmesinden önce ölçüldü) | CPU hedefi eco modu içindi |
| Insights penceresi açık | normal modla aynı | normal modla aynı | – |
| Açılış süresi | – | – | 2 saniyenin altı, tutuyor |

Ölçüm sırasında bulunan iki sorun çözüldü: (1) tepsiye gizliyken sayfa işlem listesini ve Spotify'ı yoklamaya devam ediyordu (pencerenin görünürlüğünü artık Rust bildiriyor), (2) normal modda 100 grafik çubuğu her saniye animasyon yapıyordu (ana ekranda ~%8 CPU; animasyon kaldırılınca %1–4).
    

---

# 6. Project Milestones

- M0 — Foundation (4.3)
    
- M1 — Hardware Insights (4.4)
    
- M2 — Smart Notifications (4.4)
    
- M3 — Custom Dashboard (4.5)
    
- M4 — Application Manager (4.6)
    
- M5 — Storage Analyzer (4.6)
    
- M5b — Hata düzeltme turu (4.6.1)
    
- M6 — Automation Profiles + Özel Tema (4.7)
    
- M7 — Gaming Mode (4.8)
    
- M8 — FRIDAY 4.9 Final Release
    
- M9 — P.D.C.C. Branding
    
- M10 — P.D.C.C. 5.0 Release
    
- M11 — Donanım Detayı (5.1)
    

---

# 7. Project Definition of Done

Bir özellik tamamlanmış sayılmadan önce:

- Temel işlevleri çalışıyor olmalı.
    
- Hata durumları ele alınmış olmalı.
    
- Gereksiz kaynak tüketmemeli (Bölüm 5'teki hedefleri bozmamalı).
    
- Mevcut modüllerle uyumlu olmalı.
    
- Arayüz tasarım standartlarına uymalı.
    
- EN / TR / ES çevirileri eklenmiş olmalı.
    
- Klavye ile kullanılabilir ve okunabilir olmalı (temel erişilebilirlik).
    
- Test edilmiş olmalı.
    
- Gerekli dokümantasyonu hazırlanmış olmalı.
    

---

# 8. Known Risks

|Risk|Etki|Yaklaşım|
|---|---|---|
|GPU verisi üreticiye göre değişir (NVIDIA / AMD / Intel)|GPU kartı bazı bilgisayarlarda boş kalır|Üretici bazlı okuma, okunamazsa "veri yok" göster|
|CPU sıcaklığı yönetici izni olmadan okunamayabilir|Sıcaklık uyarıları çalışmaz|Desteklenmeyen durumu açıkça göster, uyarıyı otomatik kapat|
|FPS / frametime ölçümü zor|Gaming Mode eksik kalır|5.x'e ertelendi|
|Uygulama kimliği değişimi veri kaybettirir|Kullanıcı ayarları kaybolur|Identifier Decision (Bölüm 3, 5.0)|
|`winapi` crate'i eski|Yeni Windows özellikleri eksik|Yeni kod `windows` crate ile yazılır|
|Tek dosyada büyük kod|Hata ayıklama ve yeni özellik zorlaşır|4.3 Foundation|

---

# 9. Long-Term Vision

P.D.C.C. yalnızca bir sistem monitörü veya uygulama başlatıcısı olmayacak.

Hedef, kullanıcının bilgisayarı üzerindeki kontrolünü tek bir noktada birleştiren, kişiselleştirilebilir, modüler ve performans odaklı bir masaüstü platformu oluşturmak.

**FRIDAY was the beginning. P.D.C.C. is the evolution.**
