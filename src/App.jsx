import React, { useState, useEffect, useMemo } from 'react';
import { Trophy, ChevronDown, RotateCcw, Users, Flag, Zap, Lock, Info, LogIn, AlertCircle, Loader2, Play, Copy, Check, Plus, Minus } from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, onSnapshot, updateDoc } from 'firebase/firestore';

// ============================================================================
// 🛠️ 自動樣式修復器 (Auto Style Fixer)
// 這段程式碼保證您的網頁在 StackBlitz 上看起來跟 Gemini Canvas 一模一樣
// ============================================================================
const AutoFixStyles = () => {
  useEffect(() => {
    // 檢查是否已經有 Tailwind 環境，如果沒有，就動態載入 CDN 版本
    const checkAndLoadTailwind = () => {
       // 簡單檢查一個常用的 utility class 是否有作用
       const testEl = document.createElement('div');
       testEl.className = 'hidden';
       document.body.appendChild(testEl);
       const isTailwindLoaded = window.getComputedStyle(testEl).display === 'none';
       document.body.removeChild(testEl);

       if (!isTailwindLoaded && !document.querySelector('#tailwind-cdn')) {
         console.log("偵測到樣式遺失，正在啟動自動修復...");
         const script = document.createElement('script');
         script.id = 'tailwind-cdn';
         script.src = "https://cdn.tailwindcss.com";
         document.head.appendChild(script);
       }
    };
    checkAndLoadTailwind();
  }, []);
  return null;
};

// ============================================================================
// ⚙️ 設定區塊 (Configuration)
// ============================================================================

let firebaseConfig;
let dbPathPrefix = ''; 

// 1. 嘗試讀取 Canvas 環境變數
try {
  if (typeof __firebase_config !== 'undefined') {
    firebaseConfig = JSON.parse(__firebase_config);
    const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
    dbPathPrefix = `artifacts/${appId}/public/data/`; 
  }
} catch (e) {}

// 2. 🔴 外部環境設定 (StackBlitz 請改這裡)
if (!firebaseConfig) {
  firebaseConfig = {
    apiKey: "AIzaSyDjVbkXauaFleDTJCFAUHQZZjzWVyN1v3Y",
    authDomain: "mygolfgame-a40f1.firebaseapp.com",
    projectId: "mygolfgame-a40f1",
    storageBucket: "mygolfgame-a40f1.firebasestorage.app",
    messagingSenderId: "203144903710",
    appId: "1:203144903710:web:66ed4a5bf74bc1c5e4420f",
    measurementId: "G-DNSGCDCSBM"
  };
  dbPathPrefix = ''; 
}

// 初始化 Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ============================================================================
// ⛳️ 程式邏輯開始
// ============================================================================

// --- Constants ---
const POINT_SYSTEM = {
  eagle: { label: 'Eagle', points: 16, color: 'text-purple-600', bg: 'bg-purple-100' },
  birdie: { label: 'Birdie', points: 8, color: 'text-red-600', bg: 'bg-red-100' },
  par: { label: 'Par', points: 4, color: 'text-blue-600', bg: 'bg-blue-100' },
  bogey: { label: 'Bogey', points: 2, color: 'text-gray-800', bg: 'bg-gray-100' },
  double: { label: 'D.Bogey', points: 1, color: 'text-gray-500', bg: 'bg-gray-50' },
  other: { label: 'Other', points: 0, color: 'text-gray-400', bg: 'bg-gray-50' }
};

const DEFAULT_PLAYERS = ['球員 A', '球員 B', '球員 C', '球員 D'];
const TOTAL_HOLES = 18;

// --- Helper Functions ---

const generateGameId = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

const calculateHolePoints = (strokes, par) => {
  if (strokes === '' || strokes === 0) return 0;
  const diff = strokes - par;
  if (diff <= -2) return POINT_SYSTEM.eagle.points;
  if (diff === -1) return POINT_SYSTEM.birdie.points;
  if (diff === 0) return POINT_SYSTEM.par.points;
  if (diff === 1) return POINT_SYSTEM.bogey.points;
  if (diff === 2) return POINT_SYSTEM.double.points;
  return 0;
};

const getScoreTerm = (strokes, par) => {
  if (strokes === '' || strokes === 0) return POINT_SYSTEM.other;
  const diff = strokes - par;
  if (diff <= -2) return POINT_SYSTEM.eagle;
  if (diff === -1) return POINT_SYSTEM.birdie;
  if (diff === 0) return POINT_SYSTEM.par;
  if (diff === 1) return POINT_SYSTEM.bogey;
  if (diff === 2) return POINT_SYSTEM.double;
  return POINT_SYSTEM.other;
};

const calculateGameFlow = (scores, players) => {
  const flow = {}; 
  
  let currentMultiplier = 1;
  let lockedTeams = null; 
  let prevHoleStats = null; 

  for (let h = 1; h <= TOTAL_HOLES; h++) {
    const holeData = scores[h];
    const par = holeData ? holeData.par : 4;
    
    const playerStats = players.map((_, idx) => {
      const s = holeData ? holeData[`p${idx}`] : '';
      const score = s === '' ? null : parseInt(s);
      return {
        id: idx,
        name: players[idx],
        score: score,
        points: calculateHolePoints(score, par)
      };
    });

    const isComplete = !playerStats.some(p => p.score === null);

    let teamA_Ids, teamB_Ids;
    let isLocked = false;
    let groupingMethod = '';

    if (lockedTeams) {
      teamA_Ids = lockedTeams.teamA;
      teamB_Ids = lockedTeams.teamB;
      isLocked = true;
      groupingMethod = 'LOCKED';
    } else if (h === 1) {
      teamA_Ids = [0, 3];
      teamB_Ids = [1, 2];
      groupingMethod = 'INITIAL';
    } else {
      if (prevHoleStats) {
        const sortedPrev = [...prevHoleStats].sort((a, b) => {
            if (a.score === null) return 1;
            if (b.score === null) return -1;
            return a.score - b.score;
        });
        teamA_Ids = [sortedPrev[0].id, sortedPrev[3].id]; 
        teamB_Ids = [sortedPrev[1].id, sortedPrev[2].id]; 
        groupingMethod = 'HONORS';
      } else {
        teamA_Ids = [0, 3];
        teamB_Ids = [1, 2];
        groupingMethod = 'DEFAULT';
      }
    }

    const teamA_Points = teamA_Ids.reduce((sum, id) => sum + playerStats[id].points, 0);
    const teamB_Points = teamB_Ids.reduce((sum, id) => sum + playerStats[id].points, 0);
    const rawDiff = Math.abs(teamA_Points - teamB_Points);
    const finalDiff = rawDiff * currentMultiplier;

    let winners = [];
    let losers = [];
    let tie = false;

    if (isComplete) {
      if (teamA_Points > teamB_Points) {
        winners = teamA_Ids;
        losers = teamB_Ids;
      } else if (teamB_Points > teamA_Points) {
        winners = teamB_Ids;
        losers = teamA_Ids;
      } else {
        tie = true;
      }
    }

    flow[h] = {
      isComplete,
      multiplier: currentMultiplier,
      isLocked,
      groupingMethod,
      teamA_Ids,
      teamB_Ids,
      teamA_Points,
      teamB_Points,
      rawDiff,
      finalDiff,
      winners,
      losers,
      tie
    };

    if (isComplete) {
      if (tie) {
        currentMultiplier = Math.min(currentMultiplier + 1, 3);
        lockedTeams = { teamA: teamA_Ids, teamB: teamB_Ids };
      } else {
        currentMultiplier = 1;
        lockedTeams = null;
      }
      prevHoleStats = playerStats;
    } else {
      currentMultiplier = 1;
      lockedTeams = null;
      prevHoleStats = null;
    }
  }

  return flow;
};

// --- Sub Components ---

const FooterInfo = () => (
    <div className="fixed bottom-0 w-full text-center py-1 text-[10px] text-gray-300 pointer-events-none z-0">
        Powered by React & Firebase
    </div>
);

const LandingPage = ({ onCreateGame, onJoinGame, isJoining, joinError }) => {
  const [joinId, setJoinId] = useState('');

  return (
    <div className="flex flex-col items-center justify-center min-h-[80vh] p-6 max-w-md mx-auto">
      <div className="text-center mb-10">
        <div className="bg-green-100 p-4 rounded-full inline-block mb-4">
          <Flag size={48} className="text-green-600" />
        </div>
        <h1 className="text-3xl font-bold text-gray-800 mb-2">High-Low 計分王</h1>
        <p className="text-gray-500">連線版・即時同步</p>
      </div>

      <div className="w-full space-y-6 z-10">
        <button
          onClick={onCreateGame}
          className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-4 rounded-xl shadow-lg flex items-center justify-center text-lg transition-transform active:scale-95"
        >
          <Zap className="mr-2" />
          建立新球局
        </button>

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-gray-300"></div>
          </div>
          <div className="relative flex justify-center text-sm">
            <span className="px-2 bg-gray-100 text-gray-500">或加入現有球局</span>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl shadow-md">
          <label className="block text-sm font-medium text-gray-700 mb-2">輸入 6 位數球局代碼</label>
          <div className="flex space-x-2">
            <input
              type="tel"
              value={joinId}
              onChange={(e) => setJoinId(e.target.value.replace(/\D/g,'').slice(0,6))}
              placeholder="例如: 888666"
              className="flex-1 p-3 border border-gray-300 rounded-lg text-center text-xl font-bold tracking-widest focus:ring-2 focus:ring-green-500 outline-none"
            />
            <button
              onClick={() => onJoinGame(joinId)}
              disabled={joinId.length < 6 || isJoining}
              className="bg-gray-800 text-white px-6 rounded-lg font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isJoining ? <Loader2 className="animate-spin" /> : <LogIn />}
            </button>
          </div>
          {joinError && (
             <div className="mt-3 flex flex-col text-red-500 text-sm bg-red-50 p-3 rounded border border-red-100">
               <div className="flex items-center font-bold mb-1">
                 <AlertCircle size={16} className="mr-1" />
                 加入失敗
               </div>
               <div>{joinError}</div>
             </div>
          )}
        </div>
      </div>
      <FooterInfo />
    </div>
  );
};

const SetupLobby = ({ gameId, players, onPlayerNameChange, onStartGame, isCreator, copyGameId }) => {
  return (
    <div className="min-h-screen bg-gray-100 flex flex-col items-center justify-center p-4">
      <div className="bg-white p-8 rounded-2xl shadow-xl w-full max-w-md z-10">
        <div className="text-center mb-6">
          <div className="bg-blue-100 p-3 rounded-full inline-block mb-3">
            <Users size={32} className="text-blue-600" />
          </div>
          <h2 className="text-2xl font-bold text-gray-800">設定球員名單</h2>
          <div 
            onClick={copyGameId}
            className="flex items-center justify-center mt-2 bg-gray-100 py-1 px-3 rounded-lg cursor-pointer hover:bg-gray-200 transition-colors group"
          >
            <p className="text-gray-500 text-sm mr-2">球局代碼: <span className="font-mono font-bold text-gray-800 text-lg">{gameId}</span></p>
            <Copy size={14} className="text-gray-400 group-hover:text-gray-600"/>
          </div>
          {!isCreator && <p className="text-orange-500 text-xs mt-4 animate-pulse">等待主辦人開始比賽...</p>}
        </div>

        <div className="space-y-4 mb-8">
          {players.map((p, idx) => (
            <div key={idx} className="flex items-center space-x-3">
              <span className="w-8 h-8 flex items-center justify-center bg-gray-100 text-gray-600 rounded-full font-bold text-sm">
                {idx + 1}
              </span>
              <input
                type="text"
                value={p}
                onChange={(e) => onPlayerNameChange(idx, e.target.value, false)}
                onBlur={(e) => onPlayerNameChange(idx, e.target.value, true)}
                className="flex-1 p-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-green-500 outline-none transition-all"
                placeholder={`球員 ${idx + 1} 名字`}
              />
            </div>
          ))}
        </div>

        {isCreator ? (
          <button
            onClick={onStartGame}
            className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-3 rounded-xl shadow-lg transition-transform active:scale-95 flex items-center justify-center"
          >
            <Play className="mr-2" size={20} fill="currentColor"/>
            開始比賽
          </button>
        ) : (
          <div className="text-center text-gray-400 text-sm bg-gray-50 p-3 rounded-lg">
            請等待主辦人按下開始
          </div>
        )}
      </div>
      <FooterInfo />
    </div>
  );
};

const GroupingInfo = ({ players, flowData }) => {
  const { teamA_Ids, teamB_Ids, groupingMethod } = flowData;

  let desc = '';
  switch (groupingMethod) {
    case 'LOCKED': desc = '延續上洞 (鎖定)'; break;
    case 'INITIAL': desc = '依名單順序'; break;
    case 'HONORS': desc = '依上洞成績 (Honors)'; break;
    default: desc = '預設分組';
  }

  return (
    <div className="bg-blue-50 border-b border-blue-100 p-3 text-sm">
      <div className="flex items-center justify-between mb-2">
        <span className="font-bold text-blue-800 flex items-center">
          <Info size={14} className="mr-1" />
          本洞分組 ({desc})
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white p-2 rounded border border-blue-100 flex flex-col items-center">
          <div className="text-xs text-gray-400 font-bold mb-1">TEAM A</div>
          <div className="font-medium text-gray-700 text-center leading-tight">
            {teamA_Ids.map(id => players[id]).join(' & ')}
          </div>
        </div>
        <div className="bg-white p-2 rounded border border-blue-100 flex flex-col items-center">
           <div className="text-xs text-gray-400 font-bold mb-1">TEAM B</div>
           <div className="font-medium text-gray-700 text-center leading-tight">
            {teamB_Ids.map(id => players[id]).join(' & ')}
          </div>
        </div>
      </div>
    </div>
  );
};

const HoleCard = ({ hole, scores, players, gameFlow, onScoreChange, onParChange, onPlayerNameChange }) => {
  const holeData = scores[hole];
  const flowData = gameFlow[hole];
  
  if (!holeData || !flowData) return null;

  const { multiplier, isLocked, isComplete, finalDiff, tie, winners, teamA_Ids, teamB_Ids, teamA_Points, teamB_Points } = flowData;

  return (
    <div className={`bg-white rounded-xl shadow-md overflow-hidden mb-6 border-2 ${multiplier > 1 ? 'border-yellow-400' : 'border-gray-100'}`}>
      {/* Header */}
      <div className={`text-white p-4 flex justify-between items-center ${multiplier > 1 ? 'bg-gradient-to-r from-yellow-600 to-orange-600' : 'bg-gray-800'}`}>
        <div className="flex items-center space-x-4">
          <h2 className="text-xl font-bold flex items-center">
            Hole {hole}
            {multiplier > 1 && (
              <span className="ml-2 bg-yellow-300 text-yellow-900 text-xs px-2 py-1 rounded-full flex items-center shadow-sm">
                <Zap size={12} className="mr-1 fill-current" />
                x{multiplier}
              </span>
            )}
            {isLocked && (
               <span className="ml-2 bg-blue-500 text-white text-xs px-2 py-1 rounded-full flex items-center shadow-sm">
                <Lock size={12} className="mr-1" />
                鎖定
              </span>
            )}
          </h2>
        </div>
        
        <div className="flex items-center space-x-3">
          <div className="flex items-center bg-black/20 rounded-lg select-none">
            <button 
              onClick={(e) => {
                e.currentTarget.blur();
                onParChange(hole, Math.max(3, holeData.par - 1), true);
              }}
              className="p-3 text-white hover:bg-white/10 active:bg-white/20 rounded-l-lg transition-colors"
            >
              <Minus size={16} />
            </button>
            <div className="flex flex-col items-center w-10">
               <span className="text-[10px] text-white/70 uppercase leading-none mb-0.5">Par</span>
               <span className="text-xl font-bold text-white leading-none">{holeData.par}</span>
            </div>
            <button 
              onClick={(e) => {
                e.currentTarget.blur();
                onParChange(hole, Math.min(6, holeData.par + 1), true);
              }}
              className="p-3 text-white hover:bg-white/10 active:bg-white/20 rounded-r-lg transition-colors"
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
      </div>

      <GroupingInfo 
        players={players} 
        flowData={flowData}
      />

      <div className="p-4 grid grid-cols-2 gap-4">
        {players.map((name, idx) => {
          const score = holeData[`p${idx}`];
          const term = getScoreTerm(score, holeData.par);
          
          let teamColor = 'border-gray-200';
          const isTeamA = teamA_Ids.includes(idx);
          
          if (isComplete) {
              if (winners.includes(idx)) teamColor = 'border-green-500 ring-1 ring-green-200';
              if (flowData.losers.includes(idx)) teamColor = 'border-red-200';
              if (tie) teamColor = 'border-yellow-300';
          } else {
             if (isTeamA) teamColor = 'border-blue-200 bg-blue-50/30';
          }

          return (
            <div key={idx} className={`relative border rounded-lg p-3 ${score ? term.bg : ''} ${!score && !isTeamA ? 'bg-gray-50' : ''} ${teamColor} transition-all`}>
              <div className="flex justify-between mb-1">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => onPlayerNameChange(idx, e.target.value)}
                  onBlur={(e) => onPlayerNameChange(idx, e.target.value, true)}
                  className="w-full text-sm font-medium text-gray-700 truncate bg-transparent outline-none border-b border-dashed border-gray-300 focus:border-green-500 placeholder-gray-400"
                  placeholder={`球員 ${idx + 1}`}
                />
              </div>
              <div className="flex items-end justify-between">
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="-"
                  value={score}
                  onChange={(e) => onScoreChange(hole, idx, e.target.value)}
                  onBlur={(e) => onScoreChange(hole, idx, e.target.value, true)}
                  className="w-full text-3xl font-bold bg-transparent outline-none text-gray-800"
                />
                {score && (
                  <div className="flex flex-col items-end">
                    <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${term.color} bg-white/50`}>
                      {term.label}
                    </span>
                    <span className="text-xs text-gray-500 mt-1">{calculateHolePoints(score, holeData.par)} 點</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {isComplete ? (
        <div className="bg-gray-50 p-4 border-t border-gray-100">
          <div className="flex justify-between items-center mb-3">
            <span className="text-sm text-gray-500 font-bold">本洞結果</span>
            <div className="flex items-center">
                {multiplier > 1 && <span className="text-xs text-orange-500 mr-2 font-bold">(x{multiplier})</span>}
                <span className="text-lg font-bold text-blue-600">總差額: {finalDiff} 點</span>
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className={`p-2 rounded border ${teamA_Points > teamB_Points ? 'bg-green-50 border-green-200' : 'bg-white'}`}>
              <div className="font-bold text-gray-700 mb-1 flex justify-between">
                <span>Team A</span>
                <span>{teamA_Points} pts</span>
              </div>
              <div className="text-gray-500 text-xs">
                {teamA_Ids.map(id => players[id]).join(' & ')}
              </div>
            </div>

            <div className={`p-2 rounded border ${teamB_Points > teamA_Points ? 'bg-green-50 border-green-200' : 'bg-white'}`}>
              <div className="font-bold text-gray-700 mb-1 flex justify-between">
                <span>Team B</span>
                <span>{teamB_Points} pts</span>
              </div>
              <div className="text-gray-500 text-xs">
                {teamB_Ids.map(id => players[id]).join(' & ')}
              </div>
            </div>
          </div>
          
          <div className="mt-3 text-center text-sm text-gray-600 bg-white p-2 rounded border border-gray-100">
            {tie ? (
              <div className="flex flex-col items-center text-orange-600 font-bold">
                <span>⚠️ 平手！點數無交換</span>
                <span className="text-xs font-normal text-gray-500 mt-1">
                    下洞倍率 x{Math.min(multiplier + 1, 3)} 且沿用此分組
                </span>
              </div>
            ) : (
              <span>
                贏家: <span className="font-bold text-green-600">{winners.map(id => players[id]).join(', ')}</span> 各得 {finalDiff} 點
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-gray-50 p-3 text-center text-xs text-gray-400 flex items-center justify-center">
          {multiplier > 1 ? (
              <span className="text-yellow-600 font-bold flex items-center">
                  <Lock size={12} className="mr-1"/> 
                  本洞強制沿用上一洞分組 (x{multiplier})
              </span>
          ) : (
              <span>輸入四位成績以計算結果</span>
          )}
        </div>
      )}
    </div>
  );
};

const StandingsBoard = ({ players, scores, gameFlow }) => {
    const stats = players.map((_, idx) => ({ 
        id: idx, 
        name: players[idx],
        totalScore: 0, 
        netPoints: 0 
    }));

    for (let h = 1; h <= TOTAL_HOLES; h++) {
        // Strokes
        const holeData = scores[h];
        if (holeData) {
            players.forEach((_, idx) => {
                const s = holeData[`p${idx}`];
                if (s !== '') stats[idx].totalScore += parseInt(s);
            });
        }

        // Points
        const flow = gameFlow[h];
        if (flow && flow.isComplete && !flow.tie) {
            flow.winners.forEach(id => stats[id].netPoints += flow.finalDiff);
            flow.losers.forEach(id => stats[id].netPoints -= flow.finalDiff);
        }
    }

    const sortedStats = [...stats].sort((a, b) => b.netPoints - a.netPoints);

    return (
        <div className="bg-white rounded-xl shadow-lg p-6 mb-20">
            <h2 className="text-xl font-bold mb-4 flex items-center">
                <Trophy className="mr-2 text-yellow-500" />
                即時戰績榜
            </h2>
            <div className="space-y-3">
                {sortedStats.map((d, rank) => (
                    <div key={d.id} className="flex items-center justify-between p-3 rounded-lg bg-gray-50 border border-gray-100">
                        <div className="flex items-center space-x-3">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-white ${rank === 0 ? 'bg-yellow-400' : 'bg-gray-400'}`}>
                                {rank + 1}
                            </div>
                            <div>
                                <div className="font-bold text-gray-800">{d.name}</div>
                                <div className="text-xs text-gray-500">總桿: {d.totalScore > 0 ? d.totalScore : '-'}</div>
                            </div>
                        </div>
                        <div className={`text-xl font-bold ${d.netPoints >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                            {d.netPoints > 0 ? '+' : ''}{d.netPoints}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};


// --- Main App Component ---

const GolfApp = () => {
  const [players, setPlayers] = useState(DEFAULT_PLAYERS);
  const [scores, setScores] = useState({}); 
  const [currentHole, setCurrentHole] = useState(1);
  const [gameId, setGameId] = useState(null);
  const [gameStatus, setGameStatus] = useState('loading');
  const [creatorId, setCreatorId] = useState(null);
  const [user, setUser] = useState(null);
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [loading, setLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState(null);

  // Helper to get Firestore Path
  // ✅ 自動適應路徑: Canvas 用長路徑，外部用短路徑 'games'
  const getGameRef = (gId) => doc(db, `${dbPathPrefix}games`, gId);

  // 1. Auth Setup
  // ✅ 通用登入邏輯: 優先嘗試 Custom Token (Canvas)，失敗則用匿名登入 (外部)
  useEffect(() => {
    const initAuth = async () => {
        try {
            if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
                await signInWithCustomToken(auth, __initial_auth_token);
            } else {
                // 在 StackBlitz 或正式環境會走這條路
                await signInAnonymously(auth);
            }
        } catch (error) {
            console.error("Auth Failed (如果是 403 錯誤，請檢查 Firebase Console 是否啟用了 'Anonymous' 登入)", error);
        }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (u) => {
        setUser(u);
        setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // 2. Initialize Empty Scores
  useEffect(() => {
    const initialScores = {};
    for (let i = 1; i <= TOTAL_HOLES; i++) {
      initialScores[i] = { par: 4, p0: '', p1: '', p2: '', p3: '' };
    }
    setScores(initialScores);
  }, []);

  // 3. Sync Logic
  useEffect(() => {
    if (!user || !gameId || !db) return;

    const gameDocRef = getGameRef(gameId);
    
    const unsubscribe = onSnapshot(gameDocRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.scores) setScores(data.scores);
        if (data.players) setPlayers(data.players);
        setGameStatus(data.status || 'active');
        if (data.createdBy) setCreatorId(data.createdBy);
      }
    }, (error) => {
      console.error("Sync error (如果是 permission 錯誤，請檢查 Firestore Rules)", error);
    });

    return () => unsubscribe();
  }, [user, gameId]);

  // Create Game
  const handleCreateGame = async () => {
    if (!user || !db) return;
    
    const newGameId = generateGameId();
    const initialScores = {};
    for (let i = 1; i <= TOTAL_HOLES; i++) {
      initialScores[i] = { par: 4, p0: '', p1: '', p2: '', p3: '' };
    }

    const gameDocRef = getGameRef(newGameId);
    await setDoc(gameDocRef, {
      createdAt: new Date(),
      createdBy: user.uid,
      status: 'setup',
      players: DEFAULT_PLAYERS,
      scores: initialScores
    });
    
    setGameId(newGameId);
  };

  // Join Game
  const handleJoinGame = async (inputCode) => {
    if (!user || !db) return;
    
    setIsJoining(true);
    setJoinError('');

    try {
      const gameDocRef = getGameRef(inputCode);
      const docSnap = await getDoc(gameDocRef);
      
      if (docSnap.exists()) {
        setGameId(inputCode);
      } else {
        setJoinError('找不到此球局代碼，請確認是否輸入正確。');
      }
    } catch (err) {
      console.error("Join error:", err);
      setJoinError('連線失敗，請檢查網路狀態或 Firebase 設定。');
    } finally {
      setIsJoining(false);
    }
  };

  // Save Helpers
  const saveScoreToDb = async (newScores) => {
    if (!gameId || !user || !db) return;
    const gameDocRef = getGameRef(gameId);
    await updateDoc(gameDocRef, { scores: newScores });
  };

  const savePlayersToDb = async (newPlayers) => {
    if (!gameId || !user || !db) return;
    const gameDocRef = getGameRef(gameId);
    await updateDoc(gameDocRef, { players: newPlayers });
  };

  const handleStartGame = async () => {
      if (!gameId || !user || !db) return;
      const gameDocRef = getGameRef(gameId);
      await updateDoc(gameDocRef, { status: 'active' });
  };

  const gameFlow = useMemo(() => calculateGameFlow(scores, players), [scores, players]);

  // Handlers
  const handleScoreChange = (hole, playerIdx, val, save = false) => {
    const updatedScores = {
      ...scores,
      [hole]: {
        ...scores[hole],
        [`p${playerIdx}`]: val
      }
    };
    setScores(updatedScores);
    if (save) saveScoreToDb(updatedScores);
  };

  const handleParChange = (hole, val, save = false) => {
    const updatedScores = {
      ...scores,
      [hole]: {
        ...scores[hole],
        par: parseInt(val) || 4
      }
    };
    setScores(updatedScores);
    if (save) saveScoreToDb(updatedScores);
  };
  
  const handlePlayerNameChange = (idx, newName, save = false) => {
    const newPlayers = [...players];
    newPlayers[idx] = newName;
    setPlayers(newPlayers);
    if (save) savePlayersToDb(newPlayers);
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const copyGameId = () => {
    if (gameId) {
        const text = `High-Low 球局代碼: ${gameId}`;
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.left = "-9999px";
        textArea.style.top = "0";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        
        try {
            const successful = document.execCommand('copy');
            if (successful) {
                showToast(`已複製代碼: ${gameId}`);
            } else {
                showToast('複製失敗，請手動輸入');
            }
        } catch (err) {
            console.error('Fallback copy failed', err);
            showToast('複製失敗，請手動輸入');
        }
        
        document.body.removeChild(textArea);
    }
  };

  if (loading) {
     return <div className="min-h-screen flex items-center justify-center text-green-600"><Loader2 className="animate-spin" size={48}/></div>;
  }

  const Toast = () => (
      <div className={`fixed top-10 left-1/2 transform -translate-x-1/2 bg-gray-800 text-white px-4 py-2 rounded-full shadow-lg z-50 text-sm flex items-center transition-all duration-300 ${toastMessage ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-4 pointer-events-none'}`}>
          <Check size={16} className="mr-2 text-green-400"/>
          {toastMessage}
      </div>
  );

  if (!gameId) {
    return (
      <div className="min-h-screen bg-gray-100 font-sans relative">
        {/* ✅ 自動載入樣式 */}
        <AutoFixStyles />
        <Toast />
        <LandingPage 
          onCreateGame={handleCreateGame} 
          onJoinGame={handleJoinGame} 
          isJoining={isJoining}
          joinError={joinError}
        />
      </div>
    );
  }

  if (gameStatus === 'setup') {
      return (
          <div className="relative">
            {/* ✅ 自動載入樣式 */}
            <AutoFixStyles />
            <Toast />
            <SetupLobby 
                gameId={gameId}
                players={players}
                onPlayerNameChange={handlePlayerNameChange}
                onStartGame={handleStartGame}
                isCreator={user && user.uid === creatorId}
                copyGameId={copyGameId}
            />
          </div>
      );
  }

  const currentFlow = gameFlow[currentHole];

  return (
    <div className="min-h-screen bg-gray-100 pb-20 font-sans max-w-md mx-auto shadow-2xl relative">
      {/* ✅ 自動載入樣式 */}
      <AutoFixStyles />
      <Toast />
      
      <div className={`text-white p-3 sticky top-0 z-10 shadow-md flex justify-between items-center transition-colors duration-300 ${currentFlow && currentFlow.multiplier > 1 ? 'bg-orange-600' : 'bg-green-700'}`}>
        <div className="flex flex-col">
            <h1 className="font-bold text-lg flex items-center">
            <Users size={20} className="mr-2"/> 
            High-Low
            </h1>
            <div 
                onClick={copyGameId}
                className="text-xs bg-black/20 px-2 py-0.5 rounded flex items-center cursor-pointer active:bg-black/40 hover:bg-black/30 transition-colors"
            >
                ID: {gameId} <Copy size={10} className="ml-1"/>
            </div>
        </div>
        
        <div className="flex space-x-2">
            <div className="flex items-center text-[10px] bg-black/10 px-2 rounded-full">
                <span className="w-2 h-2 bg-green-400 rounded-full mr-1 animate-pulse"></span>
                LIVE
            </div>
            <button 
            onClick={() => {
                if(window.confirm('確定要離開此球局回到大廳嗎？')) {
                    setGameId(null);
                    setScores({}); 
                }
            }}
            className="p-1 hover:bg-white/20 rounded"
            >
            <RotateCcw size={20} />
            </button>
        </div>
      </div>

      <div className="p-4">
        
        <div className="flex justify-between items-center mb-4 bg-white p-2 rounded-lg shadow-sm border border-gray-100">
          <button 
            onClick={() => setCurrentHole(h => Math.max(1, h - 1))}
            disabled={currentHole === 1}
            className="p-2 text-gray-600 disabled:opacity-30 hover:bg-gray-100 rounded-full"
          >
            <ChevronDown className="rotate-90" />
          </button>
          <div className="flex flex-col items-center">
              <div className="font-bold text-lg">第 {currentHole} 洞</div>
          </div>
          <button 
             onClick={() => setCurrentHole(h => Math.min(TOTAL_HOLES, h + 1))}
             disabled={currentHole === TOTAL_HOLES}
             className="p-2 text-gray-600 disabled:opacity-30 hover:bg-gray-100 rounded-full"
          >
            <ChevronDown className="-rotate-90" />
          </button>
        </div>

        {scores[currentHole] && (
          <HoleCard 
            hole={currentHole} 
            scores={scores} 
            players={players} 
            gameFlow={gameFlow}
            onScoreChange={handleScoreChange}
            onParChange={handleParChange}
            onPlayerNameChange={handlePlayerNameChange}
          />
        )}

        <StandingsBoard scores={scores} players={players} gameFlow={gameFlow} />

      </div>

      <FooterInfo />
      
      <div className="fixed bottom-6 left-0 right-0 bg-white border-t p-2 text-xs text-gray-500 max-w-md mx-auto shadow-inner z-20">
         <div className="flex justify-around text-center">
            <div>🦅 Eagle: 16</div>
            <div>🐦 Birdie: 8</div>
            <div>⚪ Par: 4</div>
            <div>🟫 Bogey: 2</div>
            <div>⬛ D.Bogey: 1</div>
         </div>
         <div className="text-center mt-1 text-orange-500 font-bold scale-90">
             平手時：下洞 x2 倍 (最高 x3) 並沿用分組
         </div>
      </div>
    </div>
  );
};

export default GolfApp;