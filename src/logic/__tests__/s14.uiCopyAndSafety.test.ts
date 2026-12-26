import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getStage1TipInfo } from '../../components/LessonPlayer';

const ROOT = path.resolve(__dirname, '../../..');

describe('S1-4 — Child UI safety, Uzbek copy consistency & Pufakchalar tip', () => {
  it('returns mode-appropriate Stage 1 tips and never shows letter-only tip for bubbles', () => {
    const bubblesTip = getStage1TipInfo('bubbles', false);
    expect(bubblesTip.audioKey).toBe('instr_stage1_bubbles');
    expect(bubblesTip.textUz.toLowerCase()).toContain('pufakcha');
    expect(bubblesTip.textUz).not.toContain('Harfni unutdingmi');
    expect(bubblesTip.textUz).not.toContain('Istalgan harf ustiga bos');

    const bubblesMatchedTip = getStage1TipInfo('bubbles', true);
    expect(bubblesMatchedTip).toEqual(bubblesTip);

    const sentenceTip = getStage1TipInfo('sentence_builder', false);
    expect(sentenceTip.audioKey).toBe('instr_stage1_sentence');
    expect(sentenceTip.textUz).not.toContain('Harfni unutdingmi');

    const hunterPickTip = getStage1TipInfo('word_hunter', false);
    expect(hunterPickTip.audioKey).toBe('instr_stage1_word_hunter');

    const hunterMatchedTip = getStage1TipInfo('word_hunter', true);
    expect(hunterMatchedTip.audioKey).toBe('instr_letter_help_tip');
    expect(hunterMatchedTip.textUz).toContain('Harfni unutdingmi');

    const constructorTip = getStage1TipInfo('constructor', false);
    expect(constructorTip.audioKey).toBe('instr_letter_help_tip');
  });

  it('keeps Child Home free of English letter C, Beta badge, and un-gated parent PMF feedback', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('<span className="abc-letter abc-c">D</span>');
    expect(appSrc).not.toContain('<span className="abc-letter abc-c">C</span>');
    expect(appSrc).not.toContain('beta-pill-header');
    expect(appSrc).not.toContain('Ota-ona fikri');

    const childFooterMatch = appSrc.match(/<footer className="app-beta-footer">([\s\S]*?)<\/footer>/);
    expect(childFooterMatch?.[1]).toBeTruthy();
    expect(childFooterMatch?.[1]).toContain('ZukkoKids');
    expect(childFooterMatch?.[1]).not.toContain('Beta');

    const lessonPlayerSrc = fs.readFileSync(path.join(ROOT, 'src/components/LessonPlayer.tsx'), 'utf8');
    expect(lessonPlayerSrc).not.toContain('<FeedbackModal');
    expect(lessonPlayerSrc).not.toContain('shouldAutoOpenFirstSessionFeedback');
  });

  it('unifies brand name (ZukkoKids) and age range (5–7 yoshli) across SEO & UI copy', () => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const welcomeSrc = fs.readFileSync(path.join(ROOT, 'src/components/WelcomeScreen.tsx'), 'utf8');
    const parentCornerSrc = fs.readFileSync(path.join(ROOT, 'src/components/ParentCorner.tsx'), 'utf8');
    const manifestSrc = fs.readFileSync(path.join(ROOT, 'src/data/assetManifest.ts'), 'utf8');

    expect(indexHtml).toContain('<title>ZukkoKids —');
    expect(indexHtml).toContain('content="ZukkoKids — 5–7 yoshli bolalar uchun');
    expect(indexHtml).not.toContain('6–7 yoshli');
    expect(indexHtml).not.toContain('property="og:site_name" content="Zukko Kids"');

    expect(welcomeSrc).not.toContain('Zukko Kids');
    expect(welcomeSrc).toContain('<span>ZukkoKids</span>');
    expect(welcomeSrc).not.toContain('Sinov (Beta)');
    expect(parentCornerSrc).not.toContain('Zukko Kids');
    expect(parentCornerSrc).toContain('ZukkoKids ilovasi bo‘yicha fikr');
    expect(parentCornerSrc).not.toContain('Sinov (Beta)');
    expect(manifestSrc).not.toContain('Zukko Kids');
  });
});
