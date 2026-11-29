// Mobile nav toggle
const navToggle = document.getElementById('nav-toggle');
const navMenu = document.getElementById('nav-menu');

if (navToggle && navMenu) {
  navToggle.addEventListener('click', () => {
    navMenu.classList.toggle('active');
  });
}

// Sticky header shadow on scroll
const header = document.querySelector('.site-header');
if (header) {
  window.addEventListener('scroll', () => {
    header.classList.toggle('scrolled', window.scrollY > 10);
  });
}

// Meta Pixel — Contact event on all booking/WhatsApp CTAs
document.addEventListener('click', function(e) {
  if (e.target.closest('.whatsapp-float, .btn-whatsapp, .btn-cta, .btn-appointment')) {
    if (typeof fbq === 'function') fbq('track', 'Contact');
  }
});

// GA4 / Tag Manager — contact events pushed to the dataLayer.
// GTM turns these into GA4 events (whatsapp_click, phone_click, email_click).
// Only on the live domain, so preview builds do not pollute the data.
document.addEventListener('click', function(e) {
  if (!/(^|\.)drnorfaizal\.com$/.test(location.hostname)) return;
  var a = e.target.closest && e.target.closest('a[href]');
  if (!a) return;
  var href = a.getAttribute('href') || '';
  var name = null;
  if (href.indexOf('wa.me/') !== -1 || href.indexOf('api.whatsapp.com') !== -1) name = 'whatsapp_click';
  else if (href.indexOf('tel:') === 0) name = 'phone_click';
  else if (href.indexOf('mailto:') === 0) name = 'email_click';
  if (!name) return;
  var urgent = /urgent|segera/i.test(a.className + ' ' + a.textContent);
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: name,
    contact_location: a.closest('.whatsapp-float, .fd-wa-float') ? 'float' : (a.closest('footer') ? 'footer' : 'page'),
    contact_urgent: urgent,
    page_lang: document.documentElement.lang,
    page_path: location.pathname
  });
});
