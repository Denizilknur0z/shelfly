# Shelfly · Klinik Stok Takip Sistemi

Sistem Analizi ve Tasarımı 1 (MBIL 211) final projesi.

- Teknoloji: HTML, CSS, JavaScript (çerçevesiz). Veriler tarayıcıda (localStorage) saklanır.
- Roller: Yönetici (tüm ekranlar ve kullanıcı yönetimi), Depo sorumlusu, Satın alma sorumlusu. Yeni hesapları yönetici açar. Giriş ekranındaki demo düğmeleriyle depo ve satın alma rolleri parolasız denenebilir.
- Parolalar tuzlu SHA-256 özeti olarak saklanır.
- Çalıştırma: `index.html` dosyasını açın.
- Test: `node --test`
- Canlı adres: https://denizilknur0z.github.io/shelfly/
- Hesaplar kurgusaldır; yalnızca bu örnek uygulama içindir.

Sınırlar: Sunucu ve gerçek kimlik doğrulama yoktur; kayıtlar ve açılan hesaplar yalnızca aynı tarayıcıda görünür. Giriş denetimi tarayıcıda çalıştığı için gerçek güvenlik sağlamaz.
