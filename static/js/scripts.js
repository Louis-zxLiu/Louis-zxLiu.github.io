const contentDirectory = 'contents/';

function updateTheme(theme) {
    document.documentElement.dataset.theme = theme;
    document.getElementById('theme-toggle').setAttribute('aria-pressed', String(theme === 'dark'));
}

updateTheme(document.documentElement.dataset.theme);
systemTheme.addEventListener('change', event => {
    if (!preferredTheme) updateTheme(event.matches ? 'dark' : 'light');
});

document.getElementById('theme-toggle').addEventListener('click', () => {
    preferredTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    updateTheme(preferredTheme);
    try {
        localStorage.setItem('homepage-theme', preferredTheme);
    } catch {}
});

function updateNavigation() {
    const section = window.location.hash.split('/')[0];
    const currentSection = ['', '#page-top', '#main-content'].includes(section) ? '#home' : section;
    for (const link of document.querySelectorAll('.site-nav a')) {
        if (link.hash === currentSection) {
            link.setAttribute('aria-current', 'location');
        } else {
            link.removeAttribute('aria-current');
        }
    }
}

window.addEventListener('hashchange', updateNavigation);
updateNavigation();

async function fetchContent(file) {
    const response = await fetch(contentDirectory + file);
    if (!response.ok) throw new Error(`Could not load ${file} (HTTP ${response.status})`);
    return response.text();
}

function escapeHtml(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, character => entities[character]);
}

function showStatus(container, message) {
    const status = document.createElement('p');
    status.className = 'content-status';
    status.textContent = message;
    container.replaceChildren(status);
}

fetchContent('config.yml').then(text => {
    const config = jsyaml.load(text) || {};
    for (const [key, value] of Object.entries(config)) {
        const element = document.getElementById(key);
        if (!element) continue;

        if (key === 'sidebar-email') {
            element.href = `mailto:${value}`;
            element.title = value;
        } else if (key === 'profile-github' || key === 'profile-scholar') {
            element.href = value;
        } else if (key === 'copyright-text') {
            element.innerHTML = value;
        } else {
            element.textContent = value;
        }
    }
}).catch(console.error);

const markdownOptions = { mangle: false, headerIds: false };
for (const name of ['home', 'experience', 'awards']) {
    const container = document.getElementById(`${name}-md`);
    fetchContent(`${name}.md`)
        .then(markdown => {
            container.innerHTML = marked.parse(markdown, markdownOptions);
            window.MathJax?.typeset?.([container]);
        })
        .catch(() => showStatus(container, 'This section could not be loaded.'));
}

function renderPublication(publication) {
    const { title, authors, venue, description, image, image_alt: imageAlt, links } = publication;
    const linksHtml = Object.entries(links || {}).map(([label, href]) =>
        `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(label)}</a>`
    ).join('');

    return `
        <article class="publication">
            ${image ? `<img class="publication-image" src="${escapeHtml(image)}" alt="${escapeHtml(imageAlt || 'Method overview')}">` : ''}
            <div>
                ${venue ? `<p class="publication-venue">${escapeHtml(venue)}</p>` : ''}
                <h3>${escapeHtml(title)}</h3>
                ${authors ? `<p>${authors}</p>` : ''}
                ${description ? `<p class="publication-description">${escapeHtml(description)}</p>` : ''}
                ${linksHtml ? `<div class="publication-links">${linksHtml}</div>` : ''}
            </div>
        </article>`;
}

async function loadPublications() {
    const container = document.getElementById('publications-container');
    const filters = document.getElementById('publication-filters');
    const status = document.getElementById('publication-status');
    let publications;

    try {
        publications = jsyaml.load(await fetchContent('publications.yml')) || [];
    } catch {
        showStatus(container, 'Publications could not be loaded.');
        return;
    }

    function showPublications(filter) {
        const visible = filter === 'selected' ? publications.filter(publication => publication.selected) : publications;
        if (visible.length) {
            container.innerHTML = visible.map(renderPublication).join('');
            status.textContent = `${visible.length} ${visible.length === 1 ? 'publication' : 'publications'} shown.`;
        } else {
            const message = filter === 'selected' ? 'No publications are marked as selected.' : 'No publications yet.';
            showStatus(container, message);
            status.textContent = message;
        }
    }

    const buttons = filters.querySelectorAll('button');
    for (const button of buttons) {
        button.addEventListener('click', () => {
            for (const filter of buttons) filter.setAttribute('aria-pressed', String(filter === button));
            showPublications(button.dataset.filter);
        });
    }
    filters.hidden = publications.length === 0;
    showPublications('all');
}

function postHash(file) {
    return `#blog/${encodeURIComponent(file)}`;
}

async function loadBlog() {
    const list = document.getElementById('blog-list');
    const article = document.getElementById('blog-content');
    const back = document.getElementById('back-to-blog-list');
    const section = document.getElementById('blog');
    const heading = document.getElementById('blog-heading');
    let posts;

    try {
        posts = jsyaml.load(await fetchContent('blogs.yml')) || [];
    } catch {
        showStatus(list, 'The blog could not be loaded.');
        return;
    }

    if (posts.length) {
        list.innerHTML = `<ul class="blog-posts">${posts.map(post => `
            <li>
                <time datetime="${escapeHtml(post.date)}">${escapeHtml(post.date)}</time>
                <div>
                    <a href="${postHash(post.file)}">${escapeHtml(post.title)}</a>
                    ${post.description ? `<p>${escapeHtml(post.description)}</p>` : ''}
                </div>
            </li>`).join('')}</ul>`;
    } else {
        showStatus(list, 'No posts yet.');
    }

    async function showPostAtLocation() {
        const hash = window.location.hash;
        const readingPost = hash.startsWith('#blog/');
        const wasReading = !article.hidden;
        list.hidden = readingPost;
        article.hidden = back.hidden = !readingPost;

        if (!readingPost) {
            if (wasReading && hash === '#blog') heading.focus({ preventScroll: true });
            return;
        }

        showStatus(article, 'Loading post…');
        section.scrollIntoView();
        const post = posts.find(item => postHash(item.file) === hash);
        if (!post) {
            showStatus(article, 'This post could not be found.');
            return;
        }

        try {
            const markdown = await fetchContent(`blogs/${post.file.split('/').map(encodeURIComponent).join('/')}`);
            if (window.location.hash !== hash) return;
            article.innerHTML = marked.parse(markdown, markdownOptions);
            const title = article.firstElementChild;
            if (title?.tagName === 'H1') {
                const postHeading = document.createElement('h3');
                postHeading.className = 'post-title';
                postHeading.append(...title.childNodes);
                title.replaceWith(postHeading);
            }
            window.MathJax?.typeset?.([article]);
            heading.focus({ preventScroll: true });
        } catch {
            if (window.location.hash === hash) showStatus(article, 'This post could not be loaded.');
        }
    }

    window.addEventListener('hashchange', showPostAtLocation);
    showPostAtLocation();
}

loadPublications();
loadBlog();
