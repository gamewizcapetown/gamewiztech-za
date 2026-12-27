(function () {
  'use strict';

  var DATA = window.CGC_DATA || { generated: '', categories: [], products: [] };
  var PRODUCTS = DATA.products || [];
  var CATEGORIES = DATA.categories || [];

  var TILE = 160;
  var COLS = 12;
  var PER_SHEET = 144;
  var PAGE_SIZE = 24;
  var ZAR_TO_USD = (typeof window !== 'undefined' && typeof ZAR_TO_USD !== 'undefined') ? ZAR_TO_USD : 16.36;

  var CAT_ICONS = {
    'Console Accessories': '\uD83C\uDFAE',
    'Cellphone Accessories': '\uD83D\uDCF1',
    'Accessories': '\uD83C\uDFA7',
    'Computer and Laptop Accessories': '\uD83D\uDCBB',
    'Surveilance': '\uD83D\uDCF9',
    'Cable/Adapter/Converter': '\uD83D\uDD0C'
  };

  var state = { cat: null, sub: null, stock: 'all', q: '', sort: 'default', page: 1 };
  var visibleCache = [];

  var $ = function (id) { return document.getElementById(id); };
  var grid = $('productGrid');
  var emptyState = $('emptyState');
  var pagination = $('pagination');
  var resultCount = $('resultCount');
  var categoryList = $('categoryList');
  var mobileCat = $('mobileCategorySelect');
  var searchInput = $('productSearch');
  var sortSelect = $('productSort');
  var stockFilter = $('stockFilter');

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtRand(n) {
    var num = Number(n) || 0;
    var hasDec = Math.round(num) !== num;
    return 'R' + num.toLocaleString('en-ZA', { minimumFractionDigits: hasDec ? 2 : 0, maximumFractionDigits: 2 });
  }

  function thumbStyle(imgIndex) {
    var sheet = Math.floor(imgIndex / PER_SHEET) + 1;
    var pos = imgIndex % PER_SHEET;
    var col = pos % COLS;
    var row = Math.floor(pos / COLS);
    var name = 'images/products/sheet-' + (sheet < 10 ? '0' + sheet : sheet) + '.jpg';
    return "background-image:url('" + name + "');background-position:-" + (col * TILE) + "px -" + (row * TILE) + "px;";
  }

  function countByCategory() {
    var map = {};
    PRODUCTS.forEach(function (p) {
      if (!map[p.cat]) map[p.cat] = { total: 0, subs: {} };
      map[p.cat].total++;
      if (p.sub) map[p.cat].subs[p.sub] = (map[p.cat].subs[p.sub] || 0) + 1;
    });
    return map;
  }

  function renderCategories() {
    var counts = countByCategory();
    var html = '';
    html += '<li><button type="button" class="cat-btn' + (!state.cat ? ' active' : '') + '" data-cat="" data-sub="">' +
      '<span>All Products</span><span class="cat-count">' + PRODUCTS.length.toLocaleString('en-ZA') + '</span></button></li>';
    CATEGORIES.forEach(function (cat) {
      var c = counts[cat.name] || { total: 0, subs: {} };
      if (!c.total) return;
      var isParentActive = state.cat === cat.name && !state.sub;
      html += '<li class="cat-item-parent">';
      html += '<button type="button" class="cat-btn' + (isParentActive ? ' active' : '') + '" data-cat="' + esc(cat.name) + '" data-sub="">' +
        '<span>' + esc(cat.name) + '</span><span class="cat-count">' + c.total.toLocaleString('en-ZA') + '</span></button>';
      var subs = (cat.subs || []).filter(function (s) { return c.subs[s] > 0; });
      if (subs.length) {
        html += '<ul class="cat-sublist">';
        subs.forEach(function (sub) {
          var isSubActive = state.cat === cat.name && state.sub === sub;
          html += '<li><button type="button" class="cat-btn cat-sub-btn' + (isSubActive ? ' active' : '') + '" data-cat="' + esc(cat.name) + '" data-sub="' + esc(sub) + '">' +
            '<span>' + esc(sub) + '</span><span class="cat-count">' + c.subs[sub].toLocaleString('en-ZA') + '</span></button></li>';
        });
        html += '</ul>';
      }
      html += '</li>';
    });
    categoryList.innerHTML = html;

    // mobile select
    var opts = '<option value="">All Products (' + PRODUCTS.length.toLocaleString('en-ZA') + ')</option>';
    CATEGORIES.forEach(function (cat) {
      var c = counts[cat.name] || { total: 0, subs: {} };
      if (!c.total) return;
      opts += '<option value="' + esc(cat.name) + '">' + esc(cat.name) + ' (' + c.total.toLocaleString('en-ZA') + ')</option>';
      var subs = (cat.subs || []).filter(function (s) { return c.subs[s] > 0; });
      subs.forEach(function (sub) {
        opts += '<option value="' + esc(cat.name) + '||' + esc(sub) + '">&nbsp;&nbsp;&mdash; ' + esc(sub) + ' (' + c.subs[sub].toLocaleString('en-ZA') + ')</option>';
      });
    });
    mobileCat.innerHTML = opts;
    syncMobileSelect();
  }

  function syncMobileSelect() {
    if (!mobileCat) return;
    var val = state.cat ? (state.sub ? state.cat + '||' + state.sub : state.cat) : '';
    var found = false;
    for (var i = 0; i < mobileCat.options.length; i++) {
      if (mobileCat.options[i].value === val) { found = true; break; }
    }
    mobileCat.value = found ? val : '';
  }

  function baseFiltered() {
    var tokens = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    return PRODUCTS.filter(function (p) {
      if (state.cat && p.cat !== state.cat) return false;
      if (state.sub && p.sub !== state.sub) return false;
      if (tokens.length) {
        var hay = (p.name + ' ' + (p.cat || '') + ' ' + (p.sub || '') + ' ' + (p.itemNo || '')).toLowerCase();
        for (var i = 0; i < tokens.length; i++) {
          if (hay.indexOf(tokens[i]) === -1) return false;
        }
      }
      return true;
    });
  }

  function applyStock(list) {
    if (state.stock === 'in') return list.filter(function (p) { return p.stock; });
    if (state.stock === 'out') return list.filter(function (p) { return !p.stock; });
    return list;
  }

  function applySort(list) {
    var arr = list.slice();
    function cmp(a, b) {
      // Out-of-stock products always last
      var ao = a.stock ? 0 : 1;
      var bo = b.stock ? 0 : 1;
      if (ao !== bo) return ao - bo;
      if (state.sort === 'price-asc') return a.price - b.price;
      if (state.sort === 'price-desc') return b.price - a.price;
      if (state.sort === 'name-asc') return a.name.localeCompare(b.name);
      if (state.sort === 'name-desc') return b.name.localeCompare(a.name);
      return 0; // default: preserve original order (stable sort)
    }
    arr.sort(cmp);
    return arr;
  }

  function cardHtml(p) {
    var inStock = !!p.stock;
    var badgeClass = !inStock ? 'out' : (p.qty > 0 && p.qty < 10 ? 'low' : 'in-stock');
    var badgeText = !inStock ? '&#10005; Out of Stock' : (p.qty > 0 && p.qty < 10 ? 'In Stock &middot; Only ' + p.qty + ' left' : '&#10003; In Stock');
    var icon = CAT_ICONS[p.cat] || '\uD83D\uDCE6';
    var thumb = p.img >= 0
      ? '<div class="product-thumb" style="' + thumbStyle(p.img) + '" role="img" aria-label="' + esc(p.name) + '"></div>'
      : '<div class="product-thumb no-image" role="img" aria-label="' + esc(p.name) + ' (no image)">' + icon + '</div>';
    var usd = (Number(p.price) / ZAR_TO_USD).toFixed(2);
    var catLine = esc(p.cat) + (p.sub ? ' &rsaquo; ' + esc(p.sub) : '');
    var button = inStock
      ? '<button type="button" class="btn add-to-cart-btn" data-id="cgc-' + p.id + '" data-name="' + esc(p.name) + '" data-price="' + p.price + '">Add to Cart</button>'
      : '<button type="button" class="btn" disabled>Out of Stock</button>';
    return '<article class="card product-card' + (inStock ? '' : ' out-of-stock') + '" data-id="' + p.id + '">' +
      '<span class="stock-badge ' + badgeClass + '">' + badgeText + '</span>' +
      thumb +
      '<h3 class="product-name">' + esc(p.name) + '</h3>' +
      '<p class="product-cat">' + catLine + '</p>' +
      '<div class="price">' + fmtRand(p.price) + ' <span class="usd-price">(~$' + usd + ')</span></div>' +
      button +
      '</article>';
  }

  function renderGrid(scrollTop) {
    var base = baseFiltered();
    var inCount = 0;
    base.forEach(function (p) { if (p.stock) inCount++; });
    var outCount = base.length - inCount;
    // update stock filter labels/counts
    if (stockFilter) {
      var btns = stockFilter.querySelectorAll('.stock-btn');
      for (var i = 0; i < btns.length; i++) {
        var kind = btns[i].getAttribute('data-stock');
        var n = kind === 'all' ? base.length : (kind === 'in' ? inCount : outCount);
        var label = kind === 'all' ? 'All' : (kind === 'in' ? 'In Stock' : 'Out of Stock');
        btns[i].textContent = label + ' (' + n.toLocaleString('en-ZA') + ')';
        var active = state.stock === kind;
        btns[i].classList.toggle('active', active);
        btns[i].setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    }

    var filtered = applySort(applyStock(base));
    visibleCache = filtered;
    var total = filtered.length;
    var totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    var start = (state.page - 1) * PAGE_SIZE;
    var pageItems = filtered.slice(start, start + PAGE_SIZE);

    if (!total) {
      grid.innerHTML = '';
      grid.hidden = true;
      emptyState.hidden = false;
      pagination.innerHTML = '';
      resultCount.textContent = '0 products';
    } else {
      grid.hidden = false;
      emptyState.hidden = true;
      grid.innerHTML = pageItems.map(cardHtml).join('');
      resultCount.textContent = 'Showing ' + (start + 1).toLocaleString('en-ZA') + '\u2013' + Math.min(start + PAGE_SIZE, total).toLocaleString('en-ZA') +
        ' of ' + total.toLocaleString('en-ZA') + (total === 1 ? ' product' : ' products');
      renderPagination(totalPages);
    }

    if (scrollTop) {
      var section = document.querySelector('.catalog-section');
      if (section) {
        var y = section.getBoundingClientRect().top + window.pageYOffset - 78;
        window.scrollTo({ top: y < 0 ? 0 : y, behavior: 'smooth' });
      }
    }
  }

  function renderPagination(totalPages) {
    if (totalPages <= 1) { pagination.innerHTML = ''; return; }
    var p = state.page;
    var pages = [];
    var add = function (n) { if (n >= 1 && n <= totalPages && pages.indexOf(n) === -1) pages.push(n); };
    add(1);
    for (var i = p - 2; i <= p + 2; i++) add(i);
    add(totalPages);
    pages.sort(function (a, b) { return a - b; });

    var html = '';
    html += '<button type="button" class="page-btn" data-page="' + (p - 1) + '"' + (p <= 1 ? ' disabled' : '') + ' aria-label="Previous page">&lsaquo; Prev</button>';
    var prev = 0;
    pages.forEach(function (n) {
      if (prev && n - prev > 1) html += '<span class="page-ellipsis">&hellip;</span>';
      html += '<button type="button" class="page-btn' + (n === p ? ' active' : '') + '" data-page="' + n + '"' + (n === p ? ' aria-current="page"' : '') + '>' + n + '</button>';
      prev = n;
    });
    html += '<button type="button" class="page-btn" data-page="' + (p + 1) + '"' + (p >= totalPages ? ' disabled' : '') + ' aria-label="Next page">Next &rsaquo;</button>';
    pagination.innerHTML = html;
  }

  // Events
  categoryList.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.cat-btn') : null;
    if (!btn) return;
    state.cat = btn.getAttribute('data-cat') || null;
    state.sub = btn.getAttribute('data-sub') || null;
    state.page = 1;
    renderCategories();
    renderGrid(true);
  });

  mobileCat.addEventListener('change', function () {
    var v = mobileCat.value;
    if (!v) { state.cat = null; state.sub = null; }
    else if (v.indexOf('||') !== -1) {
      var parts = v.split('||');
      state.cat = parts[0]; state.sub = parts[1];
    } else { state.cat = v; state.sub = null; }
    state.page = 1;
    renderCategories();
    renderGrid(true);
  });

  var searchTimer = null;
  searchInput.addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      state.q = searchInput.value.trim();
      state.page = 1;
      renderGrid(false);
    }, 120);
  });

  sortSelect.addEventListener('change', function () {
    state.sort = sortSelect.value;
    state.page = 1;
    renderGrid(false);
  });

  stockFilter.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.stock-btn') : null;
    if (!btn) return;
    state.stock = btn.getAttribute('data-stock');
    state.page = 1;
    renderGrid(false);
  });

  grid.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.add-to-cart-btn') : null;
    if (!btn) return;
    addToCart(btn.getAttribute('data-id'), btn.getAttribute('data-name'), parseFloat(btn.getAttribute('data-price')));
  });

  pagination.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.page-btn') : null;
    if (!btn || btn.disabled) return;
    var page = parseInt(btn.getAttribute('data-page'), 10);
    if (!(page >= 1)) return;
    state.page = page;
    renderGrid(true);
  });

  var clearBtn = $('clearFilters');
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      state = { cat: null, sub: null, stock: 'all', q: '', sort: 'default', page: 1 };
      searchInput.value = '';
      sortSelect.value = 'default';
      renderCategories();
      renderGrid(false);
    });
  }

  var updatedEl = $('catalogUpdated');
  if (updatedEl && DATA.generated) {
    updatedEl.textContent = 'Catalogue last updated ' + DATA.generated + '.';
  }

  renderCategories();
  renderGrid(false);
})();
