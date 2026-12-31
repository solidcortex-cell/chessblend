import { useMemo, useState } from 'react';
import {
  Crown,
  Cpu,
  GraduationCap,
  Play as PlayIcon,
  Search,
  SlidersHorizontal,
  Swords,
  User,
  Users,
} from 'lucide-react';
import { getLegend, LEGENDS } from '../../data/legends';
import {
  COACH_FEN,
  COACH_FEN_OPENINGS,
  getCoachOpening,
  playerColorForOpening,
  sideName,
} from '../../data/coachFen';
import { legendPortrait } from '../../lib/legendPortraits';
import { loadBuilderConfig } from '../../lib/blendStorage';
import { blendEntryCount, normalizeBlendConfig } from '../../lib/blend';
import { formatDifficulty } from '../../lib/bot';
import type { NavOptions, PageId } from '../../nav';
import type { Difficulty, PlayerAccount, SavedBot } from '../../types';
import { DIFFICULTIES } from '../../types';
import { Avatar, Badge, Button, Card, CardHeader } from '../../components/ui';

export type NewGameSide = 'w' | 'b' | 'random';

export type NewGameStartInput =
  | { kind: 'legend'; legendId: string; color: NewGameSide; difficulty: Difficulty }
  | { kind: 'coach'; openingId: string; difficulty: Difficulty }
  | { kind: 'blend'; botId?: string; color: NewGameSide; difficulty: Difficulty }
  | { kind: 'self'; color: NewGameSide };

type OpponentCategory = 'coach' | 'legend' | 'blend' | 'self';

export interface NewGameSetupProps {
  accounts: PlayerAccount[];
  bots: SavedBot[];
  defaultDifficulty: Difficulty;
  onStart: (input: NewGameStartInput) => void;
  onNavigate: (page: PageId, opts?: NavOptions) => void;
}

const SIDE_OPTIONS: { value: NewGameSide; label: string }[] = [
  { value: 'w', label: 'White' },
  { value: 'b', label: 'Black' },
  { value: 'random', label: 'Random' },
];

export function NewGameSetup({
  accounts,
  bots,
  defaultDifficulty,
  onStart,
  onNavigate,
}: NewGameSetupProps) {
  const [category, setCategory] = useState<OpponentCategory>('legend');
  const [legendQuery, setLegendQuery] = useState('');
  const [selectedLegendId, setSelectedLegendId] = useState('');
  const [selectedCoachOpeningId, setSelectedCoachOpeningId] = useState('');
  const [selectedBlendId, setSelectedBlendId] = useState('');
  const [color, setColor] = useState<NewGameSide>('w');
  const [difficulty, setDifficulty] = useState<Difficulty>(defaultDifficulty);

  const currentConfig = useMemo(
    () => normalizeBlendConfig(accounts, loadBuilderConfig(accounts)),
    [accounts],
  );
  const currentMembers = useMemo(() => {
    const names: string[] = [];
    for (const entry of currentConfig.accounts) {
      const account = accounts.find((item) => item.id === entry.accountId);
      if (account) names.push(account.displayName);
    }
    for (const entry of currentConfig.legends ?? []) {
      const legend = getLegend(entry.legendId);
      if (legend) names.push(legend.name);
    }
    return names;
  }, [currentConfig, accounts]);
  const hasCurrentBlend = blendEntryCount(currentConfig) > 0;
  const currentName =
    currentConfig.name?.trim() ||
    (currentMembers.length > 0
      ? `${currentMembers.slice(0, 2).join(' + ')}${currentMembers.length > 2 ? ` + ${currentMembers.length - 2} more` : ''}`
      : 'Your current blend');

  const filteredLegends = useMemo(() => {
    const needle = legendQuery.trim().toLowerCase();
    if (!needle) return LEGENDS;
    return LEGENDS.filter((legend) =>
      [legend.name, legend.country, legend.years, legend.title, legend.signature, ...legend.style]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [legendQuery]);

  const selectedLegend = category === 'legend' ? getLegend(selectedLegendId) : null;
  const selectedCoachOpening = category === 'coach' ? getCoachOpening(selectedCoachOpeningId) : null;
  const selectedBot =
    category === 'blend' && selectedBlendId && selectedBlendId !== 'current'
      ? bots.find((bot) => bot.id === selectedBlendId) ?? null
      : null;
  const selectedCurrent = category === 'blend' && selectedBlendId === 'current' && hasCurrentBlend;

  const summary =
    category === 'coach'
      ? {
          avatar: COACH_FEN.name,
          name: COACH_FEN.name,
          detail: selectedCoachOpening
            ? `${selectedCoachOpening.name} · You play ${sideName(playerColorForOpening(selectedCoachOpening))} · ≈ ${COACH_FEN.strength} Elo`
            : 'Your opening coach · pick an opening on the left',
          image: legendPortrait(COACH_FEN.id),
          accent: COACH_FEN.accent,
        }
      : category === 'self'
      ? {
          avatar: 'You',
          name: 'Yourself',
          detail: 'Two-player local game · you play both sides',
          image: undefined,
          accent: 'linear-gradient(140deg, #56647c, #1a2230)',
        }
      : selectedLegend
        ? {
            avatar: selectedLegend.name,
            name: selectedLegend.name,
            detail: `${selectedLegend.years} · ${selectedLegend.country} · ≈ ${selectedLegend.strength} Elo`,
            image: legendPortrait(selectedLegend.id),
            accent: selectedLegend.accent,
          }
        : selectedCurrent
          ? {
              avatar: currentName,
              name: currentName,
              detail: currentMembers.length ? currentMembers.slice(0, 4).join(' · ') : 'No players selected',
              image: undefined,
              accent: undefined,
            }
          : selectedBot
            ? {
                avatar: selectedBot.name,
                name: selectedBot.name,
                detail: `Saved custom blend · difficulty ${formatDifficulty(selectedBot.difficulty)}`,
                image: undefined,
                accent: undefined,
              }
            : null;

  const canStart =
    category === 'coach'
      ? !!selectedCoachOpening
      : category === 'legend'
      ? !!selectedLegend
      : category === 'blend'
        ? !!selectedCurrent || !!selectedBot
        : true;

  const chooseLegend = (legendId: string) => {
    setSelectedLegendId(legendId);
    setDifficulty(defaultDifficulty);
  };

  const chooseCoachOpening = (openingId: string) => {
    setSelectedCoachOpeningId(openingId);
    setDifficulty(defaultDifficulty);
  };

  const chooseBlend = (blendId: string) => {
    setSelectedBlendId(blendId);
    const bot = blendId === 'current' ? null : bots.find((item) => item.id === blendId);
    setDifficulty(bot ? bot.difficulty : defaultDifficulty);
  };

  const handleStart = () => {
    if (category === 'coach' && selectedCoachOpening) {
      onStart({ kind: 'coach', openingId: selectedCoachOpening.id, difficulty });
      return;
    }
    if (category === 'legend' && selectedLegend) {
      onStart({ kind: 'legend', legendId: selectedLegend.id, color, difficulty });
      return;
    }
    if (category === 'blend' && (selectedCurrent || selectedBot)) {
      onStart({
        kind: 'blend',
        botId: selectedBot?.id,
        color,
        difficulty,
      });
      return;
    }
    if (category === 'self') onStart({ kind: 'self', color });
  };

  return (
    <div className="page page-play page-newgame-setup">
      <div className="page-header">
        <div>
          <div className="eyebrow">New Game</div>
          <h1 className="page-title">Set up a new match</h1>
          <p className="page-subtitle">
            Pick an opponent and match settings. No ongoing game is loaded here. Start a new game when you are ready.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone="neutral">No game loaded</Badge>
          <Badge tone="green"><Cpu size={13} /> Stockfish 19 · local</Badge>
        </div>
      </div>

      <div className="newgame-setup-layout">
        <Card className="newgame-setup-main">
          <CardHeader
            icon={<Users size={18} />}
            title="Choose your opponent"
            subtitle="Pick Coach Fen, a legend bot, a custom blend, or yourself. The game starts only after you press Start new game."
          />
          <div className="newgame-type-grid" role="tablist" aria-label="Opponent type">
            <button
              type="button"
              role="tab"
              aria-selected={category === 'coach'}
              className={`newgame-type newgame-type-coach ${category === 'coach' ? 'is-active' : ''}`}
              data-type="coach"
              onClick={() => setCategory('coach')}
            >
              <span className="newgame-type-icon"><GraduationCap size={18} /></span>
              <span><strong>Coach Fen</strong><small>Learn an opening</small></span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={category === 'legend'}
              className={`newgame-type ${category === 'legend' ? 'is-active' : ''}`}
              data-type="legend"
              onClick={() => setCategory('legend')}
            >
              <span className="newgame-type-icon"><Crown size={18} /></span>
              <span><strong>Legend bot</strong><small>Legend Bots</small></span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={category === 'blend'}
              className={`newgame-type ${category === 'blend' ? 'is-active' : ''}`}
              data-type="blend"
              onClick={() => setCategory('blend')}
            >
              <span className="newgame-type-icon"><SlidersHorizontal size={18} /></span>
              <span><strong>Custom blend</strong><small>Current and saved blends</small></span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={category === 'self'}
              className={`newgame-type ${category === 'self' ? 'is-active' : ''}`}
              data-type="self"
              onClick={() => setCategory('self')}
            >
              <span className="newgame-type-icon"><User size={18} /></span>
              <span><strong>Yourself</strong><small>Play both sides</small></span>
            </button>
          </div>

          {category === 'coach' && (
            <div className="coach-setup">
              <div className="coach-setup-intro">
                <span className="newgame-self-panel-icon"><GraduationCap size={22} /></span>
                <div>
                  <strong>Learn an opening with Coach Fen</strong>
                  <p>
                    Pick the opening Coach Fen should play against you. Coach Fen follows its book and explains the plan
                    and key moves as you play. If you leave the book, it switches to normal play and keeps teaching.
                  </p>
                </div>
              </div>
              {(['b', 'w'] as const).map((side) => (
                <section className="coach-opening-group" key={side}>
                  <h3>
                    <Badge tone={side === 'w' ? 'neutral' : 'green'}>
                      Coach Fen plays {sideName(side)}
                    </Badge>
                    <span>You play {sideName(side === 'w' ? 'b' : 'w')}</span>
                  </h3>
                  <div className="coach-opening-grid">
                    {COACH_FEN_OPENINGS.filter((opening) => opening.side === side).map((opening) => (
                      <button
                        key={opening.id}
                        type="button"
                        className={`newgame-option coach-opening-option ${selectedCoachOpeningId === opening.id ? 'is-selected' : ''}`}
                        data-coach-opening={opening.id}
                        aria-pressed={selectedCoachOpeningId === opening.id}
                        onClick={() => chooseCoachOpening(opening.id)}
                      >
                        <span className="coach-opening-option-top">
                          <strong>{opening.name}</strong>
                          <span className="eco-code">{opening.eco}</span>
                        </span>
                        <small>{opening.summary}</small>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          {category === 'legend' && (
            <>
              <div className="newgame-search-wrap">
                <Search size={15} aria-hidden="true" />
                <input
                  className="newgame-search"
                  type="search"
                  value={legendQuery}
                  onChange={(event) => setLegendQuery(event.target.value)}
                  placeholder="Search legend bots by name, country, era or style…"
                  aria-label="Search legend bots"
                />
              </div>
              {filteredLegends.length === 0 ? (
                <p className="newgame-empty">No legend bot matches that search.</p>
              ) : (
                <ul className="newgame-list">
                  {filteredLegends.map((legend) => (
                    <li key={legend.id}>
                      <button
                        type="button"
                        className={`newgame-option ${selectedLegendId === legend.id ? 'is-selected' : ''}`}
                        data-legend={legend.id}
                        aria-pressed={selectedLegendId === legend.id}
                        onClick={() => chooseLegend(legend.id)}
                      >
                        <Avatar name={legend.name} size={38} tone={legend.accent} image={legendPortrait(legend.id)} />
                        <span className="newgame-option-main">
                          <strong>{legend.name}</strong>
                          <small>{legend.years} · {legend.country} · {legend.title}</small>
                        </span>
                        <span className="newgame-option-side">≈ {legend.strength}<small>Elo</small></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {category === 'blend' && (
            !hasCurrentBlend && bots.length === 0 ? (
              <div className="newgame-empty">
                <strong>No custom opponent yet</strong>
                <p>Build a custom opponent from imported accounts and historical players, then save it.</p>
                <Button variant="primary" onClick={() => onNavigate('players')}>
                  <Users size={15} /> Create custom opponent
                </Button>
              </div>
            ) : (
              <ul className="newgame-list is-single">
                {hasCurrentBlend && (
                  <li>
                    <button
                      type="button"
                      className={`newgame-option ${selectedBlendId === 'current' ? 'is-selected' : ''}`}
                      data-blend="current"
                      aria-pressed={selectedBlendId === 'current'}
                      onClick={() => chooseBlend('current')}
                    >
                      <Avatar name={currentName} size={38} />
                      <span className="newgame-option-main">
                        <strong>{currentName} <span className="newgame-option-tag">Current blend</span></strong>
                        <small>{currentMembers.length ? currentMembers.slice(0, 4).join(' · ') : 'No players selected'}</small>
                      </span>
                    </button>
                  </li>
                )}
                {bots.map((bot) => (
                  <li key={bot.id}>
                    <button
                      type="button"
                      className={`newgame-option ${selectedBlendId === bot.id ? 'is-selected' : ''}`}
                      data-blend={bot.id}
                      aria-pressed={selectedBlendId === bot.id}
                      onClick={() => chooseBlend(bot.id)}
                    >
                      <Avatar name={bot.name} size={38} />
                      <span className="newgame-option-main">
                        <strong>{bot.name}</strong>
                        <small>{`Saved custom blend · difficulty ${formatDifficulty(bot.difficulty)}`}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}

          {category === 'self' && (
            <div className="newgame-self-panel">
              <span className="newgame-self-panel-icon"><User size={22} /></span>
              <strong>Play yourself</strong>
              <p>
                You control both White and Black on this device. There are no bot replies, no premoves and no engine
                delay. Move either side each turn.
              </p>
            </div>
          )}
        </Card>

        <Card className="newgame-setup-side">
          <CardHeader
            icon={<Swords size={18} />}
            title="Match settings"
            subtitle="The game starts only when you press Start new game."
          />

          <div className="newgame-selected" data-selected-opponent>
            {summary ? (
              <>
                <Avatar name={summary.avatar} size={44} tone={summary.accent} image={summary.image} />
                <span className="newgame-selected-main">
                  <strong>{summary.name}</strong>
                  <small>{summary.detail}</small>
                </span>
              </>
            ) : (
              <span className="newgame-selected-empty">Pick an opponent on the left.</span>
            )}
          </div>

          {category !== 'self' && (
            <div className="field">
              <span>Difficulty</span>
              <div className="difficulty-grid" role="group" aria-label="Difficulty offset">
                {DIFFICULTIES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={`difficulty-btn ${difficulty === item ? 'is-active' : ''}`}
                    onClick={() => setDifficulty(item)}
                    aria-pressed={difficulty === item}
                  >
                    {formatDifficulty(item)}
                    <span>Elo</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {category === 'coach' ? (
            <div className="field">
              <span>Sides</span>
              {selectedCoachOpening ? (
                <div className="self-play-opponent">
                  <strong>You play {sideName(playerColorForOpening(selectedCoachOpening))}</strong>
                  <small>Coach Fen plays {sideName(selectedCoachOpening.side)} · {selectedCoachOpening.name}</small>
                </div>
              ) : (
                <div className="self-play-opponent">
                  <strong>Pick an opening</strong>
                  <small>Your side follows the opening you choose.</small>
                </div>
              )}
            </div>
          ) : (
            <div className="field">
              <span>{category === 'self' ? 'Board side' : 'Your side'}</span>
              <div className="segmented">
                {SIDE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={color === option.value ? 'is-active' : ''}
                    onClick={() => setColor(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <Button
            variant="primary"
            size="lg"
            className="newgame-setup-start"
            onClick={handleStart}
            disabled={!canStart}
          >
            <PlayIcon size={17} /> Start new game
          </Button>

          <div className="newgame-setup-links">
            <Button variant="ghost" size="sm" onClick={() => onNavigate('players')}>
              <Users size={14} /> Create custom opponent
            </Button>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('playbot')}>
              <Crown size={14} /> Legend Bots
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
