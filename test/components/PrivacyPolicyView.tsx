import React, { useState } from 'react';
import { openExternalLink } from '../utils/navigation';
import policyPage from '../public/Privacy-Policy.html?raw';

const policySection = (lang: 'ar' | 'en') =>
    new DOMParser().parseFromString(policyPage, 'text/html').getElementById(`policy-${lang}`)?.innerHTML ?? '';

const privacyStyles = `
    .qran-top-privacy-body {
        font-family: 'Tajawal', sans-serif;
        background-color: var(--color-background);
        color: var(--color-text-primary);
        line-height: 1.8;
        margin: 0;
        padding: 0;
    }
    .qran-top-privacy-container {
        max-width: 900px;
        margin: 2rem auto;
        padding: 2.5rem;
        background-color: var(--color-surface);
        border-radius: 1.5rem;
        border: 1px solid var(--color-border-default);
        box-shadow: 0 4px 20px rgba(0,0,0,0.03);
    }
    .qran-top-privacy-body h1 {
        color: var(--color-primary-text-strong);
        font-size: 2.2rem;
        font-weight: 700;
        margin: 0;
    }
    .qran-top-privacy-body h2 {
        color: var(--color-primary-text);
        font-size: 1.6rem;
        font-weight: 700;
        margin-top: 2.5rem;
        margin-bottom: 1rem;
        border-bottom: 1px solid var(--color-border-subtle);
        padding-bottom: 0.5rem;
    }
    .qran-top-privacy-body h3 {
        color: var(--color-text-primary);
        font-size: 1.25rem;
        font-weight: 600;
        margin-top: 1.75rem;
        margin-bottom: 0.75rem;
    }
    .qran-top-privacy-body p, .qran-top-privacy-body li {
        font-size: 1.05rem;
        margin-bottom: 1rem;
        color: var(--color-text-secondary);
    }
    .qran-top-privacy-body ul {
        padding-right: 22px;
    }
    .qran-top-privacy-body strong {
        color: var(--color-text-primary);
    }
    .qran-top-privacy-body a {
        color: var(--color-primary-text);
        text-decoration: none;
        font-weight: 600;
    }
    .qran-top-privacy-body a:hover {
        text-decoration: underline;
    }
    .qran-top-privacy-body footer {
        text-align: center;
        margin-top: 3rem;
        padding-top: 1.5rem;
        border-top: 1px solid var(--color-border-default);
        color: var(--color-text-muted);
    }
    .qran-top-privacy-body .lang-en {
        direction: ltr;
        text-align: left;
        font-family: system-ui, -apple-system, Roboto, sans-serif;
    }
    .qran-top-privacy-body .lang-en ul {
         padding-right: 0;
         padding-left: 22px;
    }
    .qran-top-privacy-body .lang-toggle {
        display: flex;
        justify-content: center;
        gap: 0.5rem;
        margin-bottom: 2rem;
    }
    .qran-top-privacy-body .lang-toggle button {
        background-color: var(--color-surface-hover);
        color: var(--color-text-primary);
        border: 1px solid var(--color-border-default);
        padding: 0.5rem 1.25rem;
        border-radius: 9999px;
        cursor: pointer;
        font-family: inherit;
        font-weight: 600;
        transition: all 0.2s ease;
    }
    .qran-top-privacy-body .lang-toggle button.active {
        background-color: var(--color-primary);
        color: #ffffff;
        border-color: var(--color-primary);
    }
`;

const PrivacyPolicyView: React.FC = () => {
    const [lang, setLang] = useState<'ar' | 'en'>('ar');

    const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
        const link = (e.target as HTMLElement).closest('a');
        if (!link || link.protocol === 'mailto:') return;
        e.preventDefault();
        openExternalLink(null, link.href);
    };

    return (
        <>
            <style>{privacyStyles}</style>
            <div className="qran-top-privacy-body animate-fade-in">
                <div className="qran-top-privacy-container">
                    <div className="lang-toggle">
                        <button className={lang === 'ar' ? 'active' : ''} aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
                        <button className={lang === 'en' ? 'active' : ''} aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button>
                    </div>
                    <div
                        lang={lang}
                        className={lang === 'en' ? 'lang-en' : ''}
                        onClick={handleClick}
                        dangerouslySetInnerHTML={{ __html: policySection(lang) }}
                    />
                    <footer>
                        <a href="#/">العودة إلى التطبيق الرئيسي</a>
                    </footer>
                </div>
            </div>
        </>
    );
};

export default PrivacyPolicyView;
