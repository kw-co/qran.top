import { useState, useEffect } from 'react';
import type { ResearchData } from '../data/researchData';
import { useSettingsContext } from '../contexts/SettingsContext';

let cachedResearchSurahs: Record<number, ResearchData> | null = null;
let researchLoadPromise: Promise<Record<number, ResearchData>> | null = null;

export const useResearchData = () => {
    const { isResearchModeActive } = useSettingsContext();
    const [researchData, setResearchData] = useState<Record<number, ResearchData> | null>(
        () => (isResearchModeActive ? cachedResearchSurahs : null)
    );

    useEffect(() => {
        if (!isResearchModeActive) {
            if (researchData !== null) setResearchData(null);
            return;
        }
        if (cachedResearchSurahs) {
            if (researchData !== cachedResearchSurahs) setResearchData(cachedResearchSurahs);
            return;
        }
        let cancelled = false;
        if (!researchLoadPromise) {
            researchLoadPromise = import('../data/researchData').then((module) => {
                cachedResearchSurahs = module.researchSurahs;
                return module.researchSurahs;
            });
        }
        researchLoadPromise
            .then((data) => {
                if (!cancelled) setResearchData(data);
            })
            .catch((err) => {
                researchLoadPromise = null;
                console.error("Failed to load research data:", err);
            });
        return () => { cancelled = true; };
    }, [isResearchModeActive, researchData]);

    return researchData;
};
