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
    <DialogModal id="modal-campaign" labelledBy="modal-campaign-title" cardStyle={{ maxWidth: 740 }} onClose={onClose}>
        <div class="context-header">
          <h2 id="modal-campaign-title" class="context-title">Campanha Histórica do Brasil (10 Capítulos)</h2>
          <button type="button" class="btn btn-close-x" aria-label="Fechar" onClick={onClose}>✕</button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10, fontSize: '0.875rem', color: 'var(--ink-muted)' }}>
          <span>Da Terra Brasilis antes de 1500 à inauguração de Brasília em 1960. Conclua cada capítulo para liberar o próximo e sua variante <strong>"E se?"</strong>.</span>
          <strong style={{ color: '#ffe066' }}>Estrelas: {earnedStars}/{maxStars} ★ · Guerra dos Estados: +{progress.campaignWarPoints} pts</strong>
        </div>

        <div class="prod-list" style={{ maxHeight: '66vh' }}>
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
              <div
                key={ch.id}
                class="prod-item"
                style={{
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  gap: 6,
                  opacity: unlocked ? 1 : 0.62,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                    {tribeDef && <StateFlag uf={tribeDef.code} width={24} height={16} />}
                    <strong>{ch.name}</strong>{' '}
                    <span style={{ fontSize: '0.875rem', color: 'var(--cyan)' }}>
                      ({ch.period}) · {tribeDef?.name ?? chosenTribe}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.92rem', color: '#ffe066', fontWeight: 800 }}>
                    {'★'.repeat(stars)}{'☆'.repeat(3 - stars)}
                  </div>
                </div>

                <div style={{ fontSize: '0.875rem', color: '#d6e4fb' }}>{ch.description}</div>
                {ch.systemTaught && (
                  <div style={{ fontSize: '0.875rem', color: '#5efca8' }}>
                    <strong>Sistema ensinado:</strong> {ch.systemTaught}
                  </div>
                )}

                {ch.playerChoices && ch.playerChoices.length > 1 && (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: '0.875rem' }}>
                    <span>Escolha a província:</span>
                    {ch.playerChoices.map(tid => (
                      <button
                        key={tid}
                        class={`btn ${chosenTribe === tid ? 'btn-primary' : ''}`}
                        style={{ padding: '2px 8px', fontSize: '0.875rem' }}
                        onClick={() => setSelectedChoices(prev => ({ ...prev, [ch.id]: tid }))}
                      >
                        {data.tribes[tid]?.name ?? tid}
                      </button>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                  <button
                    class="btn btn-primary"
                    disabled={!unlocked}
                    style={{ padding: '4px 12px', fontSize: '0.875rem' }}
                    onClick={() => onLaunchScenario(ch, chosenTribe)}
                  >
                    {!unlocked ? `Bloqueado (Conclua o Cap. ${num - 1})` : rec?.completed ? 'Jogar Novamente' : num === 1 ? 'Iniciar Tutorial Guiado' : 'Jogar Capítulo'}
                  </button>

                  {whatIf && (
                    <button
                      class="btn btn-gold"
                      disabled={!whatIfUnlocked}
                      style={{ padding: '4px 10px', fontSize: '0.875rem' }}
                      title={whatIf.description}
                      onClick={() => onLaunchScenario(whatIf)}
                    >
                      {whatIfUnlocked ? `Jogar "${whatIf.name}"` : '"E se?" (Conclua o capítulo para liberar)'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
    </DialogModal>
  )
}
