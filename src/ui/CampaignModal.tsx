import { Glyph } from './ArtIcons'
import { useState } from 'preact/hooks'
import type { GameData, ScenarioDef } from '../core'
import { isChapterUnlocked, totalCampaignStars } from '../storage/campaignProgress'
import type { CampaignProgress } from '../storage/campaignProgress'
import { StateFlag } from './StateFlag'
import { DialogModal } from './DialogModal'

interface CampaignModalProps {
  data: GameData
  progress: CampaignProgress
  onLaunchScenario: (scenario: ScenarioDef, chosenTribeId?: string) => void
  onClose: () => void
}

/** "Cap. 1 — Terras Originárias" vira "Terras Originárias": o número já aparece ao lado */
export const chapterTitle = (name: string) => name.replace(/^Cap\.\s*\d+\s*[—–-]\s*/i, '')

export function CampaignModal({ data, progress, onLaunchScenario, onClose }: CampaignModalProps) {
  const [selectedChoices, setSelectedChoices] = useState<Record<string, string>>({
    camp_07_provincias_revolta: 'rio_grande_do_sul',
    camp_10_marcha_oeste: 'distrito_federal',
  })

  const chapters = data.scenarioList
    .filter(s => s.kind === 'campanha' && typeof s.chapterNumber === 'number')
    .sort((a, b) => (a.chapterNumber ?? 0) - (b.chapterNumber ?? 0))

  const earnedStars = totalCampaignStars(progress)
  const maxStars = chapters.length * 3

  return (
    <DialogModal id="modal-campaign" labelledBy="modal-campaign-title" cardClassName="is-campaign" onClose={onClose}>
      <header class="modal-head">
        <h2 id="modal-campaign-title">Campanha</h2>
        <span class="campaign-stars num-tabular"><Glyph name="star" size={16} /> {earnedStars} de {maxStars}</span>
        <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={onClose}><Glyph name="close" size={18} /></button>
      </header>
      <p class="modal-lead">
        De antes de 1500 à inauguração de Brasília, em 1960. Cada capítulo concluído abre o próximo e uma versão “E se?”.
        {progress.campaignWarPoints > 0 && ` Sua campanha já rendeu ${progress.campaignWarPoints} pontos na Guerra dos Estados.`}
      </p>

      <ol class="chapter-list">
        {chapters.map(ch => {
          const num = ch.chapterNumber ?? 1
          const unlocked = isChapterUnlocked(num, chapters, progress)
          const rec = progress.chapters[ch.id]
          const stars = rec?.stars ?? 0
          const whatIf = ch.whatIfVariantId ? data.scenarios[ch.whatIfVariantId] : undefined
          const whatIfUnlocked = Boolean(ch.whatIfVariantId && progress.unlockedWhatIfs.includes(ch.whatIfVariantId))
          const chosenTribe = selectedChoices[ch.id] ?? ch.playerTribeId
          const tribeDef = chosenTribe ? data.tribes[chosenTribe] : undefined

          return (
            <li key={ch.id} class={`chapter${unlocked ? '' : ' is-closed'}`}>
              <span class="chapter-num num-tabular">{unlocked ? num : <Glyph name="lock" size={18} />}</span>
              <div class="chapter-copy">
                <h3>{chapterTitle(ch.name)}</h3>
                <div class="modal-sub-muted chapter-meta">
                  {ch.period}
                  {tribeDef && <><StateFlag uf={tribeDef.code} width={20} height={14} /> {tribeDef.name}</>}
                </div>
                {unlocked && (
                  <>
                    <p>{ch.description}</p>
                    {ch.systemTaught && <p class="modal-sub-muted">Você aprende: {ch.systemTaught}</p>}
                    {ch.playerChoices && ch.playerChoices.length > 1 && (
                      <div class="segmented chapter-choice" role="group" aria-label="Escolha a província">
                        {ch.playerChoices.map(tid => (
                          <button
                            key={tid}
                            type="button"
                            class={chosenTribe === tid ? 'is-active' : ''}
                            aria-pressed={chosenTribe === tid}
                            onClick={() => setSelectedChoices(prev => ({ ...prev, [ch.id]: tid }))}
                          >
                            {data.tribes[tid]?.name ?? tid}
                          </button>
                        ))}
                      </div>
                    )}
                    <div class="chapter-actions">
                      <button type="button" class={`btn${rec?.completed ? '' : ' btn-gold'}`} onClick={() => onLaunchScenario(ch, chosenTribe)}>
                        {rec?.completed ? 'Jogar de novo' : num === 1 ? 'Começar' : 'Jogar'}
                      </button>
                      {whatIf && whatIfUnlocked && (
                        <button type="button" class="btn" data-hint={`${whatIf.name}|${whatIf.description}`} onClick={() => onLaunchScenario(whatIf, chosenTribe)}>
                          E se?
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
              {unlocked && (
                <span class="chapter-stars" role="img" aria-label={`${stars} de 3 estrelas`}>
                  {[1, 2, 3].map(n => (
                    <span key={n} class={n <= stars ? 'is-on' : ''}><Glyph name="star" size={16} /></span>
                  ))}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </DialogModal>
  )
}
