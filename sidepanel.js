const form = document.getElementById('og-form');
const urlInput = document.getElementById('url-input');
const runButton = document.getElementById('run-check');
const statusEl = document.getElementById('status');

const tabButtons = Array.from(document.querySelectorAll('[data-tab]'));
const tabPanels = Array.from(document.querySelectorAll('[data-panel]'));

const previewSection = document.getElementById('preview');
const previewMedia = document.getElementById('preview-media');
const previewSite = document.getElementById('preview-site');
const previewTitle = document.getElementById('preview-title');
const previewDescription = document.getElementById('preview-description');
const previewMeta = document.getElementById('preview-meta');

const detailsSection = document.getElementById('details');
const tagList = document.getElementById('tag-list');
const copyJsonButton = document.getElementById('copy-json');
const openLink = document.getElementById('open-link');

const runButtonLabel = runButton.textContent;
let currentData = null;
let lastPreviewUrl = '';

function setStatus(message, type = '') {
  statusEl.textContent = message;
  statusEl.classList.toggle('is-loading', type === 'loading');
  statusEl.classList.toggle('is-error', type === 'error');
  statusEl.classList.toggle('is-success', type === 'success');
}

function setBusy(isBusy) {
  runButton.disabled = isBusy;
  runButton.textContent = isBusy ? 'Loading...' : runButtonLabel;
}

function setActiveTab(tabId) {
  tabButtons.forEach((button) => {
    const isActive = button.dataset.tab === tabId;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-selected', String(isActive));
    button.tabIndex = isActive ? 0 : -1;
  });

  tabPanels.forEach((panel) => {
    panel.hidden = panel.dataset.panel !== tabId;
  });

  if (tabId === 'current') {
    previewActiveTab({ force: true });
  } else {
    previewSection.hidden = true;
    detailsSection.hidden = true;
    currentData = null;
    lastPreviewUrl = '';
  }
}

async function loadActiveTabUrl({ silent = false } = {}) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tab && tab.url ? tab.url : '';

    if (!url && !silent) {
      setStatus('No active tab URL found.', 'error');
    }

    return url;
  } catch (error) {
    if (!silent) {
      setStatus('Could not read the active tab.', 'error');
    }
    return '';
  }
}

function normalizeUrl(input) {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Add a URL to preview.');
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withScheme);

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http and https URLs are supported.');
  }

  return parsed.toString();
}

function getMetaContent(doc, selector) {
  const element = doc.querySelector(selector);
  if (!element) {
    return '';
  }
  return (element.getAttribute('content') || '').trim();
}

function resolveBaseUrl(doc, fallbackUrl) {
  const baseTag = doc.querySelector('base[href]');
  if (!baseTag) {
    return fallbackUrl;
  }

  const href = (baseTag.getAttribute('href') || '').trim();
  if (!href) {
    return fallbackUrl;
  }

  try {
    return new URL(href, fallbackUrl).toString();
  } catch (error) {
    return fallbackUrl;
  }
}

function toAbsoluteUrl(value, baseUrl) {
  if (!value) {
    return '';
  }

  try {
    return new URL(value, baseUrl).toString();
  } catch (error) {
    return value;
  }
}

function extractOgData(doc, inputUrl, responseUrl) {
  const raw = {
    'og:title': getMetaContent(doc, 'meta[property="og:title"]'),
    'og:description': getMetaContent(doc, 'meta[property="og:description"]'),
    'og:image': getMetaContent(doc, 'meta[property="og:image"]'),
    'og:image:secure_url': getMetaContent(doc, 'meta[property="og:image:secure_url"]'),
    'og:url': getMetaContent(doc, 'meta[property="og:url"]'),
    'og:site_name': getMetaContent(doc, 'meta[property="og:site_name"]'),
    'og:type': getMetaContent(doc, 'meta[property="og:type"]'),
    'twitter:card': getMetaContent(doc, 'meta[name="twitter:card"]'),
    'twitter:title': getMetaContent(doc, 'meta[name="twitter:title"]'),
    'twitter:description': getMetaContent(doc, 'meta[name="twitter:description"]'),
    'twitter:image': getMetaContent(doc, 'meta[name="twitter:image"]'),
    description: getMetaContent(doc, 'meta[name="description"]')
  };

  const finalUrl = raw['og:url'] || responseUrl || inputUrl;
  const baseUrl = resolveBaseUrl(doc, finalUrl);
  const imageCandidate =
    raw['og:image'] || raw['og:image:secure_url'] || raw['twitter:image'];
  const image = toAbsoluteUrl(imageCandidate, baseUrl);

  const title = raw['og:title'] || raw['twitter:title'] || doc.title || 'Untitled page';
  const description =
    raw['og:description'] ||
    raw['twitter:description'] ||
    raw.description ||
    'No description tag found.';

  let hostname = '';
  try {
    hostname = new URL(finalUrl).hostname.replace(/^www\./, '');
  } catch (error) {
    hostname = '';
  }

  return {
    inputUrl,
    finalUrl,
    hostname,
    title,
    description,
    image,
    siteName: raw['og:site_name'] || hostname,
    type: raw['og:type'] || 'website',
    raw
  };
}

function renderPreview(data) {
  previewSection.hidden = false;
  previewSection.classList.remove('fade-in');
  void previewSection.offsetWidth;
  previewSection.classList.add('fade-in');

  previewSite.textContent = data.siteName || data.hostname || 'Unknown site';
  previewTitle.textContent = data.title;
  previewDescription.textContent = data.description;

  previewMedia.innerHTML = '';
  if (data.image) {
    const image = document.createElement('img');
    image.src = data.image;
    image.alt = data.title;
    previewMedia.appendChild(image);
  } else {
    previewMedia.textContent = 'No image';
  }

  previewMeta.innerHTML = '';
  const metaItems = [
    { label: 'Type', value: data.type },
    { label: 'Host', value: data.hostname || 'unknown' },
    { label: 'Image', value: data.image ? 'Yes' : 'No' }
  ];

  metaItems.forEach((item) => {
    const span = document.createElement('span');
    span.textContent = `${item.label}: ${item.value}`;
    previewMeta.appendChild(span);
  });

  detailsSection.hidden = false;
  detailsSection.classList.remove('fade-in');
  void detailsSection.offsetWidth;
  detailsSection.classList.add('fade-in');

  tagList.innerHTML = '';
  Object.entries(data.raw).forEach(([label, value]) => {
    const tag = document.createElement('div');
    tag.className = 'tag';

    const tagLabel = document.createElement('div');
    tagLabel.className = 'tag-label';
    tagLabel.textContent = label;

    const tagValue = document.createElement('div');
    tagValue.className = 'tag-value';
    tagValue.textContent = value || 'Not found';
    if (!value) {
      tagValue.classList.add('is-missing');
    }

    tag.appendChild(tagLabel);
    tag.appendChild(tagValue);
    tagList.appendChild(tag);
  });

  openLink.href = data.finalUrl;
  currentData = data;
}

async function fetchPreview(targetUrl) {
  setBusy(true);
  setStatus('Fetching page...', 'loading');

  try {
    const response = await fetch(targetUrl, { redirect: 'follow' });
    if (!response.ok) {
      throw new Error(`Request failed with ${response.status}.`);
    }

    const html = await response.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    const data = extractOgData(doc, targetUrl, response.url);
    renderPreview(data);
    setStatus(`Preview ready for ${data.hostname || data.finalUrl}.`, 'success');
  } catch (error) {
    setStatus(error.message || 'Could not fetch the URL.', 'error');
  } finally {
    setBusy(false);
  }
}

async function previewActiveTab({ force = false, silent = false } = {}) {
  const tabUrl = await loadActiveTabUrl({ silent });

  if (!tabUrl) {
    if (!silent) {
      setStatus('No active tab URL found.', 'error');
    }
    return;
  }

  let targetUrl = '';
  try {
    targetUrl = normalizeUrl(tabUrl);
  } catch (error) {
    setStatus(error.message, 'error');
    return;
  }

  if (!force && targetUrl === lastPreviewUrl) {
    return;
  }

  lastPreviewUrl = targetUrl;
  fetchPreview(targetUrl);
}

tabButtons.forEach((button) => {
  button.addEventListener('click', () => {
    setStatus('');
    setActiveTab(button.dataset.tab);
  });
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  setStatus('');

  let targetUrl = '';
  try {
    targetUrl = normalizeUrl(urlInput.value);
  } catch (error) {
    setStatus(error.message, 'error');
    return;
  }

  fetchPreview(targetUrl);
});

copyJsonButton.addEventListener('click', async () => {
  if (!currentData) {
    setStatus('Run a preview first.', 'error');
    return;
  }

  try {
    await navigator.clipboard.writeText(JSON.stringify(currentData, null, 2));
    setStatus('Copied JSON to clipboard.', 'success');
  } catch (error) {
    setStatus('Copy failed.', 'error');
  }
});

setActiveTab('current');
