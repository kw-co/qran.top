import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { CheckIcon, DownloadIcon, LockClosedIcon, XIcon } from './icons';

interface PWAInstallCardProps {
    compact?: boolean;
}

export const PWAInstallCard: React.FC<PWAInstallCardProps> = ({ compact = false }) => {
    const {
        isInstallable,
        isInstalled,
        isIOS,
        isStoragePersisted,
        requestPersistentStorage,
        promptInstall,
    } = usePWAInstall();

    const [isInstalling, setIsInstalling] = useState(false);
    const [showIOSGuide, setShowIOSGuide] = useState(false);
    const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

    const handleInstall = async () => {
        if (isInstalling) return;
        setFeedbackMsg(null);

        if (isIOS && !isInstallable) {
            setShowIOSGuide(true);
            return;
        }

        setIsInstalling(true);
        try {
            const res = await promptInstall();
            if (res === 'accepted') {
                setFeedbackMsg('تم بدء تثبيت التطبيق على جهازك.');
            } else if (res === 'already_installed') {
                setFeedbackMsg('التطبيق مثبت بالفعل على هذا الجهاز.');
            } else if (res === 'unavailable') {
                if (isIOS) {
                    setShowIOSGuide(true);
                } else {
                    setFeedbackMsg('يمكنك التثبيت من قائمة المتصفح عبر اختيار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».');
                }
            }
        } finally {
            setIsInstalling(false);
        }
    };

    const handleEnablePersistence = async () => {
        const granted = await requestPersistentStorage();
        setFeedbackMsg(
            granted
                ? 'تم تفعيل تثبيت الذاكرة لحماية الملفات الصوتية من الحذف التلقائي.'
                : 'سيدعم المتصفح تثبيت الذاكرة تلقائياً عند تثبيت التطبيق أو استخدامه باستمرار.'
        );
    };

    return (
        <>
            <div className={`rounded-xl border border-border-default bg-surface ${compact ? 'p-3.5' : 'p-4 sm:p-5'} space-y-3`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-sm text-text-primary">
                                تثبيت التطبيق وحفظ الذاكرة الدائمة
                            </h3>
                            {isInstalled && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                    <CheckIcon className="w-3.5 h-3.5" />
                                    مثبت كبرنامج
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-text-muted leading-relaxed">
                            {isInstalled
                                ? 'التطبيق يعمل الآن كبرنامج مستقل على جهازك وتُحفظ التلاوات والبيانات محلياً.'
                                : 'ثبّت التطبيق على هاتفك أو حاسوبك ليعمل كبرنامج مستقل وسريع ويحافظ على التلاوات المحفوظة.'}
                        </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {!isInstalled && (
                            <button
                                type="button"
                                onClick={handleInstall}
                                disabled={isInstalling}
                                className="min-h-[40px] px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-hover active:scale-95 transition-all cursor-pointer flex items-center gap-2 disabled:opacity-60"
                            >
                                <DownloadIcon className="w-4 h-4" />
                                <span>{isInstalling ? 'جاري التثبيت...' : 'تثبيت التطبيق'}</span>
                            </button>
                        )}

                        {isStoragePersisted === false && (
                            <button
                                type="button"
                                onClick={handleEnablePersistence}
                                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-border-default bg-surface-subtle hover:bg-surface-hover text-xs font-bold text-text-primary transition-colors cursor-pointer flex items-center gap-1.5"
                            >
                                <LockClosedIcon className="w-3.5 h-3.5 text-primary" />
                                <span>حماية الذاكرة</span>
                            </button>
                        )}

                        {isStoragePersisted === true && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                                <LockClosedIcon className="w-3.5 h-3.5" />
                                <span>الذاكرة محمية من المسح</span>
                            </span>
                        )}
                    </div>
                </div>

                {feedbackMsg && (
                    <div className="text-xs text-text-secondary bg-surface-subtle border border-border-subtle rounded-lg px-3 py-2">
                        {feedbackMsg}
                    </div>
                )}
            </div>

            {showIOSGuide && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" dir="rtl" onClick={() => setShowIOSGuide(false)}>
                    <div className="bg-surface border border-border-default rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between">
                            <h4 className="font-bold text-base text-text-primary">تثبيت التطبيق على آيفون وآيباد</h4>
                            <button
                                type="button"
                                onClick={() => setShowIOSGuide(false)}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-surface-subtle cursor-pointer"
                                aria-label="إغلاق"
                            >
                                <XIcon className="w-4 h-4" />
                            </button>
                        </div>
                        <ol className="space-y-2.5 text-xs text-text-secondary leading-relaxed list-decimal pr-4">
                            <li>افتح التطبيق في متصفح <strong>Safari</strong>.</li>
                            <li>اضغط على زر <strong>المشاركة (Share)</strong> في شريط المتصفح بالأسفل.</li>
                            <li>اختر <strong>إضافة إلى الصفحة الرئيسية (Add to Home Screen)</strong> ثم اضغط <strong>إضافة</strong>.</li>
                        </ol>
                        <button
                            type="button"
                            onClick={() => setShowIOSGuide(false)}
                            className="w-full min-h-[42px] rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-hover transition-colors cursor-pointer"
                        >
                            فهمت
                        </button>
                    </div>
                </div>
            )}
        </>
    );
};

export default PWAInstallCard;
