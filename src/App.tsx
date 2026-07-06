import React, { useState, useMemo, useRef, useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";

// 사용자 타입 정의
interface User {
  id: string;
  studentId: string; // 학번
  name: string;      // 이름
  birthYear: number; // 출생연도
  gender: "남" | "여";
  grade: "A급" | "B급" | "C급" | "D급" | "E급";
  ratingScore: number;     // 자동 계산 등급점수
  adjustedRating: number;  // 보정 등급점수
  team: "청팀" | "백팀";
  group: "1그룹" | "2그룹" | "3그룹" | "4그룹" | "5그룹" | "6그룹";
}

// 매치 대진표 타입
interface Team {
  player1: User;
  player2: User;
  avgRating: number;
}

interface Match {
  id: string;
  team1: Team;
  team2: Team;
  diff: number;
}

const CURRENT_YEAR = 2026;

// 급수별 기본 점수 매핑
const GRADE_BASE_RATINGS = {
  "A급": 100,
  "B급": 90,
  "C급": 80,
  "D급": 70,
  "E급": 60,
};

export default function App() {
  const [isFullscreen, setIsFullscreen] = useState(false);
  
  // 1. 현재 창이 '대진표 결과창'인지 URL 파라미터 감지 (?window=result)
  const isResultWindow = useMemo(() => {
    return typeof window !== "undefined" && window.location.search.includes("window=result");
  }, []);

  // 2. 현재 창이 '사용자 입력창(등록/수정)'인지 URL 파라미터 감지 (?window=userForm)
  const isUserFormWindow = useMemo(() => {
    return typeof window !== "undefined" && window.location.search.includes("window=userForm");
  }, []);

  // 수정 시 대상 사용자 ID 파싱
  const editId = useMemo(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    return params.get("editId");
  }, []);

  // Tauri 실행 환경 여부 감지
  const isTauri = useMemo(() => {
    return typeof window !== "undefined" && (window as any).__TAURI_INTERNALS__ !== undefined;
  }, []);

  // ----------------------------------------------------
  // [A] 공통 데이터 동기화 및 로컬스토리지 바인딩
  // ----------------------------------------------------
  const [users, setUsers] = useState<User[]>(() => {
    try {
      const stored = localStorage.getItem("users");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (e) {
      console.error("로컬스토리지 파싱 에러:", e);
    }
    return [
      { id: "1", studentId: "20201234", name: "김민우", birthYear: 1998, gender: "남", grade: "A급", ratingScore: 100, adjustedRating: 98, team: "청팀", group: "1그룹" },
      { id: "2", studentId: "20182345", name: "이지혜", birthYear: 1995, gender: "여", grade: "B급", ratingScore: 90, adjustedRating: 88, team: "백팀", group: "2그룹" },
      { id: "3", studentId: "20153456", name: "박성진", birthYear: 1991, gender: "남", grade: "C급", ratingScore: 75, adjustedRating: 80, team: "청팀", group: "3그룹" },
      { id: "4", studentId: "20124567", name: "최수영", birthYear: 1988, gender: "여", grade: "D급", ratingScore: 62, adjustedRating: 65, team: "백팀", group: "4그룹" }
    ];
  });

  // 상태가 바뀔 때마다 스토리지에 동기화
  useEffect(() => {
    localStorage.setItem("users", JSON.stringify(users));
  }, [users]);

  // 다른 창(등록/수정 창)의 변경 사항 실시간 수신 리스너
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "users" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setUsers(parsed);
          }
        } catch (err) {
          console.error("스토리지 변경 수신 실패:", err);
        }
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  // ----------------------------------------------------
  // [B] 대진표 및 창 제어 상태
  // ----------------------------------------------------
  const [resultMatches, setResultMatches] = useState<Match[]>([]);
  const [viewType, setViewType] = useState<"list" | "tree">("list");

  useEffect(() => {
    if (isResultWindow) {
      const loadMatches = () => {
        const stored = localStorage.getItem("generatedMatches");
        if (stored) {
          try {
            setResultMatches(JSON.parse(stored));
          } catch (e) {
            console.error("매치 데이터 로드 실패:", e);
          }
        }
      };
      loadMatches();
      window.addEventListener("storage", loadMatches);
      return () => window.removeEventListener("storage", loadMatches);
    }
  }, [isResultWindow]);

  // 창 물리 닫기 핸들러
  const handleResultWindowClose = async () => {
    try {
      await getCurrentWindow().close();
    } catch (e) {
      console.warn("Tauri 창 닫기 실패:", e);
      window.close();
    }
  };

  // ----------------------------------------------------
  // [C] 입력 폼 제어용 로컬 상태 (등록/수정창 분기 전용)
  // ----------------------------------------------------
  const [studentId, setStudentId] = useState("");
  const [name, setName] = useState("");
  const [birthYear, setBirthYear] = useState<number>(1996);
  const [gender, setGender] = useState<"남" | "여">("남");
  const [grade, setGrade] = useState<User["grade"]>("C급");
  const [adjustedRating, setAdjustedRating] = useState<number>(80);
  const [team, setTeam] = useState<User["team"]>("청팀");
  const [group, setGroup] = useState<User["group"]>("1그룹");

  // 수정 대상 유저가 있는 경우 초기 입력 로드
  useEffect(() => {
    if (isUserFormWindow && editId) {
      const stored = localStorage.getItem("users");
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            const target = parsed.find((u) => u.id === editId);
            if (target) {
              setStudentId(target.studentId);
              setName(target.name);
              setBirthYear(target.birthYear);
              setGender(target.gender);
              setGrade(target.grade);
              setAdjustedRating(target.adjustedRating);
              setTeam(target.team || "청팀");
              setGroup(target.group || "1그룹");
            }
          }
        } catch (e) {
          console.error("에디터 초기 로드 실패:", e);
        }
      }
    }
  }, [isUserFormWindow, editId]);

  // 나이 계산
  const calculateAge = (year: number) => {
    return CURRENT_YEAR - year;
  };

  // 자동 계산 등급점수
  const autoRatingScore = useMemo(() => {
    const base = GRADE_BASE_RATINGS[grade] || 60;
    const age = calculateAge(birthYear);
    const deduction = age > 30 ? age - 30 : 0;
    return Math.max(0, base - deduction);
  }, [grade, birthYear]);

  const handleGradeChange = (g: User["grade"]) => {
    setGrade(g);
    setAdjustedRating(GRADE_BASE_RATINGS[g]);
  };

  // ----------------------------------------------------
  // [D] 사용자 폼 새 창 제출 핸들러 (등록/수정 병합)
  // ----------------------------------------------------
  const handleSubmitUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return alert("이름을 입력해 주세요.");
    if (!studentId.trim()) return alert("학번을 입력해 주세요.");

    const stored = localStorage.getItem("users");
    let currentList: User[] = [];
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          currentList = parsed;
        }
      } catch (err) {
        console.error(err);
      }
    }

    if (editId) {
      // 수정 모드
      const updated = currentList.map((u) =>
        u.id === editId
          ? {
              ...u,
              studentId,
              name,
              birthYear,
              gender,
              grade,
              ratingScore: autoRatingScore,
              adjustedRating,
              team,
              group,
            }
          : u
      );
      localStorage.setItem("users", JSON.stringify(updated));
    } else {
      // 신규 등록 모드
      const newUser: User = {
        id: Date.now().toString(),
        studentId,
        name,
        birthYear,
        gender,
        grade,
        ratingScore: autoRatingScore,
        adjustedRating,
        team,
        group,
      };
      const updated = [...currentList, newUser];
      localStorage.setItem("users", JSON.stringify(updated));
    }

    // 변경 내용 저장 후 창 닫기
    handleResultWindowClose();
  };

  // ----------------------------------------------------
  // [E] 메인 관리자 전용 제어 핸들러
  // ----------------------------------------------------
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [csvFilePath, setCsvFilePath] = useState<string>("");
  const [csvFileName, setCsvFileName] = useState<string>("badminton_players.csv");

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sortKey, setSortKey] = useState<keyof User | "">("");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  const [filterGenders, setFilterGenders] = useState<Set<"남" | "여">>(new Set());
  const [filterTeams, setFilterTeams] = useState<Set<"청팀" | "백팀">>(new Set());
  const [filterGroups, setFilterGroups] = useState<Set<User["group"]>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");

  const handleMinimize = async () => {
    try {
      await getCurrentWindow().minimize();
    } catch (e) {
      console.warn("Tauri 최소화 실패:", e);
    }
  };

  const handleMaximize = async () => {
    try {
      const win = getCurrentWindow();
      await win.toggleMaximize();
      const max = await win.isMaximized();
      setIsFullscreen(max);
    } catch (e) {
      console.warn("Tauri 최대화 실패:", e);
    }
  };

  const handleClose = async () => {
    if (confirm("정말 종료 하겠습니까?")) {
      try {
        await invoke("exit_app");
      } catch (e) {
        console.warn("Tauri 프로세스 종료 실패:", e);
        window.close();
      }
    }
  };

  // 새 창 열기 핸들러
  const handleOpenUserForm = async (userId?: string) => {
    if (isTauri) {
      try {
        await invoke("open_user_form_window", { editId: userId });
      } catch (e) {
        console.error("Tauri 등록 창 기동 실패:", e);
        const url = userId ? `?window=userForm&editId=${userId}` : "?window=userForm";
        window.open(url, "user-form", "width=500,height=700");
      }
    } else {
      const url = userId ? `?window=userForm&editId=${userId}` : "?window=userForm";
      window.open(url, "user-form", "width=500,height=700");
    }
  };

  const handleDeleteUser = (id: string) => {
    if (confirm("정말로 이 사용자를 삭제하시겠습니까?")) {
      const updated = users.filter((u) => u.id !== id);
      setUsers(updated);
      const newSelected = new Set(selectedUserIds);
      newSelected.delete(id);
      setSelectedUserIds(newSelected);
    }
  };

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedUserIds(new Set(filteredUsers.map((u) => u.id)));
    } else {
      setSelectedUserIds(new Set());
    }
  };

  const handleSelectUser = (id: string) => {
    const newSelected = new Set(selectedUserIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedUserIds(newSelected);
  };

  const handleSort = (key: keyof User) => {
    let direction: "asc" | "desc" = "asc";
    if (sortKey === key && sortDirection === "asc") {
      direction = "desc";
    }
    setSortKey(key);
    setSortDirection(direction);
  };

  // CSV 파싱 공통 로직
  const parseCsvContent = (content: string) => {
    const lines = content.split(/\r?\n/);
    const importedUsers: User[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const cols = line.split(",").map((c) => c.replace(/^["']|["']$/g, "").trim());
      if (cols.length >= 5) {
        const studentId = cols[0];
        const name = cols[1];
        const birthYear = parseInt(cols[2]) || 1996;
        const gender = (cols[3] === "여" ? "여" : "남") as "남" | "여";
        const grade = (cols[4] || "C급") as User["grade"];

        const base = GRADE_BASE_RATINGS[grade] || 60;
        const age = CURRENT_YEAR - birthYear;
        const deduction = age > 30 ? age - 30 : 0;
        const ratingScore = Math.max(0, base - deduction);
        const adjustedRating = cols[5] ? parseInt(cols[5]) || ratingScore : ratingScore;

        const teamVal = (cols[6] === "백팀" ? "백팀" : "청팀") as User["team"];
        const groupVal = (cols[7] && cols[7].includes("그룹") ? cols[7] : "1그룹") as User["group"];

        importedUsers.push({
          id: `${Date.now()}-${i}`,
          studentId,
          name,
          birthYear,
          gender,
          grade,
          ratingScore,
          adjustedRating,
          team: teamVal,
          group: groupVal,
        });
      }
    }
    return importedUsers;
  };

  // CSV 파일 로드 트리거
  const handleLoadCsvClick = async () => {
    if (isTauri && invoke) {
      try {
        const res: any = await invoke("load_csv");
        if (res && res.content) {
          setCsvFilePath(res.path);
          const nameParts = res.path.split(/[/\\]/);
          setCsvFileName(nameParts[nameParts.length - 1]);
          const parsed = parseCsvContent(res.content);
          if (parsed.length > 0) {
            setUsers(parsed);
            setSelectedUserIds(new Set());
            alert(`${parsed.length}명의 사용자를 성공적으로 불러왔습니다.`);
          }
        }
      } catch (err) {
        alert(`Tauri 파일 로드 실패: ${err}`);
      }
    } else {
      if (fileInputRef.current) {
        fileInputRef.current.click();
      }
    }
  };

  // 브라우저 파일 업로드 이벤트 핸들러
  const handleBrowserFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCsvFileName(file.name);
    setCsvFilePath(file.name);

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const parsed = parseCsvContent(text);
      if (parsed.length > 0) {
        setUsers(parsed);
        setSelectedUserIds(new Set());
        alert(`${parsed.length}명의 사용자를 성공적으로 불러왔습니다.`);
      } else {
        alert("파싱 가능한 CSV 데이터가 없습니다.");
      }
    };
    reader.readAsText(file, "UTF-8");
  };

  // CSV 파일 내보내기/저장 트리거
  const handleSaveCsv = async () => {
    if (users.length === 0) return alert("저장할 사용자 목록이 없습니다.");

    let csvContent = "학번,이름,출생연도,성별,급수,등급점수,보정등급점수,팀,그룹\n";
    users.forEach((u) => {
      csvContent += `"${u.studentId}","${u.name}",${u.birthYear},"${u.gender}","${u.grade}",${u.ratingScore},${u.adjustedRating},"${u.team || "청팀"}","${u.group || "1그룹"}"\n`;
    });

    if (isTauri && invoke) {
      try {
        const savedPath = await invoke("save_csv", { content: csvContent });
        if (savedPath) {
          setCsvFilePath(savedPath as string);
          const nameParts = (savedPath as string).split(/[/\\]/);
          setCsvFileName(nameParts[nameParts.length - 1]);
          alert("성공적으로 CSV 파일을 저장했습니다.");
        }
      } catch (err) {
        alert(`Tauri 파일 저장 실패: ${err}`);
      }
    } else {
      const blob = new Blob([new Uint8Array([0xEF, 0xBB, 0xBF]), csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", csvFileName);
      link.style.visibility = "hidden";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      alert("브라우저 다운로드 폴더에 CSV 파일을 전송했습니다.");
    }
  };

  // 대진표 생성 알고리즘
  const generateBadmintonMatches = async () => {
    const selectedList = users.filter((u) => selectedUserIds.has(u.id));

    if (selectedList.length < 4) {
      alert("복식 경기를 생성하려면 최소 4명의 사용자를 선택해 주세요.");
      return;
    }

    if (selectedList.length % 4 !== 0) {
      alert(`현재 선택된 인원은 ${selectedList.length}명입니다. 복식 4인 매치를 위해 인원수를 4의 배수로 맞추거나 남은 인원이 제외됩니다.`);
    }

    const sortedPlayers = [...selectedList].sort((a, b) => b.adjustedRating - a.adjustedRating);
    const validCount = Math.floor(sortedPlayers.length / 4) * 4;
    const gamePlayers = sortedPlayers.slice(0, validCount);

    const matchesList: Match[] = [];

    for (let i = 0; i < gamePlayers.length; i += 4) {
      const group = gamePlayers.slice(i, i + 4);
      
      const team1: Team = {
        player1: group[0],
        player2: group[3],
        avgRating: (group[0].adjustedRating + group[3].adjustedRating) / 2
      };

      const team2: Team = {
        player1: group[1],
        player2: group[2],
        avgRating: (group[1].adjustedRating + group[2].adjustedRating) / 2
      };

      matchesList.push({
        id: `match-${i / 4 + 1}`,
        team1,
        team2,
        diff: Math.abs(team1.avgRating - team2.avgRating)
      });
    }

    localStorage.setItem("generatedMatches", JSON.stringify(matchesList));

    if (isTauri) {
      try {
        await invoke("open_result_window");
      } catch (err) {
        console.error("Tauri 결과창 생성 실패:", err);
        window.open("?window=result", "match-result", "width=1200,height=900");
      }
    } else {
      window.open("?window=result", "match-result", "width=1200,height=900");
    }
  };

  // 필터링 및 정렬 데이터 (성별/팀/그룹 다중 중복 필터 결합)
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      // 1. 텍스트 검색 필터
      const term = searchQuery.toLowerCase();
      const matchesSearch =
        u.name.toLowerCase().includes(term) ||
        u.studentId.includes(term) ||
        u.grade.includes(term);

      // 2. 성별 다중 필터
      const matchesGender = filterGenders.size === 0 || filterGenders.has(u.gender);

      // 3. 팀 다중 필터
      const matchesTeam = filterTeams.size === 0 || filterTeams.has(u.team);

      // 4. 그룹 다중 필터
      const matchesGroup = filterGroups.size === 0 || filterGroups.has(u.group);

      return matchesSearch && matchesGender && matchesTeam && matchesGroup;
    });
  }, [users, searchQuery, filterGenders, filterTeams, filterGroups]);

  const sortedUsers = useMemo(() => {
    if (!sortKey) return filteredUsers;
    return [...filteredUsers].sort((a, b) => {
      let aVal = a[sortKey];
      let bVal = b[sortKey];

      if (typeof aVal === "string" && typeof bVal === "string") {
        return sortDirection === "asc"
          ? aVal.localeCompare(bVal)
          : bVal.localeCompare(aVal);
      } else {
        return sortDirection === "asc"
          ? (aVal as number) - (bVal as number)
          : (bVal as number) - (aVal as number);
      }
    });
  }, [filteredUsers, sortKey, sortDirection]);

  // =========================================================================
  // [F] 렌더링 분기 1: 사용자 정보 등록/수정 전용 팝업 창 (500 * 700 디자인)
  // =========================================================================
  if (isUserFormWindow) {
    return (
      <div className="flex flex-col w-screen h-screen bg-slate-950 text-slate-100 overflow-hidden font-sans border border-slate-800 shadow-2xl p-6 select-none bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-slate-900 via-slate-950 to-black">
        <header className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
          <h3 className="text-sm font-bold text-slate-200 tracking-wide uppercase">
            {editId ? "👤 사용자 정보 수정" : "➕ 신규 사용자 등록"}
          </h3>
          <button
            onClick={handleResultWindowClose}
            className="text-xs text-slate-400 hover:text-slate-200 bg-slate-900 border border-slate-850 hover:bg-slate-850 px-2.5 py-1 rounded transition-colors cursor-pointer"
          >
            닫기
          </button>
        </header>

        <form onSubmit={handleSubmitUser} className="flex-1 overflow-y-auto space-y-4 pr-1">
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">학번</label>
            <input
              type="text"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="예: 20201234"
              className="w-full bg-slate-950 border border-slate-800 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3 py-2 text-sm text-slate-200 transition-all outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">이름</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="홍길동"
              className="w-full bg-slate-950 border border-slate-800 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3 py-2 text-sm text-slate-200 transition-all outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              출생연도 (나이: {calculateAge(birthYear)}세)
            </label>
            <input
              type="number"
              value={birthYear}
              onChange={(e) => setBirthYear(parseInt(e.target.value) || CURRENT_YEAR)}
              min="1950"
              max={CURRENT_YEAR}
              className="w-full bg-slate-950 border border-slate-800 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3 py-2 text-sm text-slate-200 transition-all outline-none font-mono"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">성별</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setGender("남")}
                className={`py-1.5 text-xs font-semibold rounded-md border transition-all cursor-pointer ${
                  gender === "남"
                    ? "bg-blue-600/20 border-blue-500 text-blue-400 shadow-md"
                    : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}
              >
                남성
              </button>
              <button
                type="button"
                onClick={() => setGender("여")}
                className={`py-1.5 text-xs font-semibold rounded-md border transition-all cursor-pointer ${
                  gender === "여"
                    ? "bg-pink-600/20 border-pink-500 text-pink-400 shadow-md"
                    : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}
              >
                여성
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">급수</label>
            <select
              value={grade}
              onChange={(e) => handleGradeChange(e.target.value as User["grade"])}
              className="w-full bg-slate-950 border border-slate-800 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3 py-2 text-sm text-slate-300 transition-all outline-none"
            >
              <option value="A급">A급 (기준점: 100)</option>
              <option value="B급">B급 (기준점: 90)</option>
              <option value="C급">C급 (기준점: 80)</option>
              <option value="D급">D급 (기준점: 70)</option>
              <option value="E급">E급 (기준점: 60)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">팀 (청팀/백팀)</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTeam("청팀")}
                className={`py-1.5 text-xs font-semibold rounded-md border transition-all cursor-pointer ${
                  team === "청팀"
                    ? "bg-blue-600/20 border-blue-500 text-blue-400 shadow-md"
                    : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}
              >
                청팀
              </button>
              <button
                type="button"
                onClick={() => setTeam("백팀")}
                className={`py-1.5 text-xs font-semibold rounded-md border transition-all cursor-pointer ${
                  team === "백팀"
                    ? "bg-slate-100/10 border-slate-300 text-slate-200 shadow-md"
                    : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}
              >
                백팀
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">그룹</label>
            <select
              value={group}
              onChange={(e) => setGroup(e.target.value as User["group"])}
              className="w-full bg-slate-950 border border-slate-800 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3 py-2 text-sm text-slate-300 transition-all outline-none"
            >
              <option value="1그룹">1그룹</option>
              <option value="2그룹">2그룹</option>
              <option value="3그룹">3그룹</option>
              <option value="4그룹">4그룹</option>
              <option value="5그룹">5그룹</option>
              <option value="6그룹">6그룹</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">
                자동 등급 점수
              </label>
              <div className="w-full bg-slate-950 border border-slate-800/40 rounded-lg px-3 py-2 text-sm font-semibold text-slate-400 font-mono">
                {autoRatingScore}
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-300 mb-1">
                보정 등급 점수
              </label>
              <input
                type="number"
                value={adjustedRating}
                onChange={(e) => setAdjustedRating(parseInt(e.target.value) || 0)}
                min="0"
                max="150"
                className="w-full bg-slate-950 border border-slate-800 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3 py-2 text-sm text-slate-200 transition-all outline-none font-mono font-semibold"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3 bg-blue-600 hover:bg-blue-500 active:scale-98 text-white text-xs font-semibold rounded-lg shadow-lg shadow-blue-600/20 transition-all cursor-pointer mt-4"
          >
            {editId ? "💾 수정 내용 반영" : "➕ 사용자 추가 완료"}
          </button>
        </form>
      </div>
    );
  }

  // =========================================================================
  // [G] 렌더링 분기 2: 대진표 결과창 화면 (1200 * 900 전용 레이아웃)
  // =========================================================================
  if (isResultWindow) {
    const leftMatches = resultMatches.filter((_, idx) => idx % 2 === 0);
    const rightMatches = resultMatches.filter((_, idx) => idx % 2 === 1);

    return (
      <div className="flex flex-col w-screen h-screen bg-slate-950 text-slate-100 overflow-hidden font-sans border border-slate-800 shadow-2xl">
        <header className="flex items-center justify-between px-6 py-4 bg-slate-900 border-b border-slate-800 select-none">
          <div className="flex items-center space-x-2">
            <span className="w-3 h-3 rounded-full bg-blue-500 animate-pulse"></span>
            <span className="font-bold text-sm tracking-wider text-slate-200">
              🏸 배드민턴 복식 대진표 매칭 결과 판
            </span>
          </div>
          
          <div className="flex bg-slate-950 p-1 rounded-lg border border-slate-800/80">
            <button
              onClick={() => setViewType("list")}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                viewType === "list"
                  ? "bg-blue-600 text-white shadow-md"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              📋 목록 형식
            </button>
            <button
              onClick={() => setViewType("tree")}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                viewType === "tree"
                  ? "bg-blue-600 text-white shadow-md"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              🌲 대진표 Tree
            </button>
          </div>

          <button
            onClick={handleResultWindowClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-rose-650 hover:text-white rounded-lg text-xs font-semibold border border-slate-700 transition-colors cursor-pointer"
          >
            창 닫기
          </button>
        </header>

        <main className="flex-1 overflow-hidden p-6 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-slate-900 via-slate-950 to-black">
          <div className="h-full flex flex-col space-y-4 max-w-7xl mx-auto">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-lg font-bold text-white">
                  {viewType === "list" ? "생성된 경기 대진표 (목록)" : "양방향 확장형 브래킷 (Center-converging)"}
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  선택된 선수들의 보정 등급점수 기준 High-Low 방식으로 팀 평균 균형을 맞춘 대진입니다.
                </p>
              </div>
              <span className="text-xs bg-blue-500/10 text-blue-400 px-3 py-1 rounded-full border border-blue-500/20 font-bold font-mono">
                총 {resultMatches.length}개 게임 매치
              </span>
            </div>

            {resultMatches.length === 0 ? (
              <div className="text-center p-20 bg-slate-900/40 rounded-2xl border border-slate-800">
                <span className="text-sm text-slate-500">불러올 대진표 매칭 데이터가 없거나 로딩 중입니다.</span>
              </div>
            ) : viewType === "list" ? (
              <div className="flex-1 overflow-y-auto pr-1 grid grid-cols-1 md:grid-cols-2 gap-6">
                {resultMatches.map((match, index) => (
                  <div
                    key={match.id}
                    className="bg-slate-900/40 backdrop-blur-xl border border-slate-800/80 rounded-2xl p-5 flex flex-col justify-between hover:border-blue-500/30 transition-all duration-200 shadow-xl h-fit"
                  >
                    <div className="flex justify-between items-center border-b border-slate-800/60 pb-3 mb-4 text-xs">
                      <span className="font-extrabold text-blue-400 tracking-widest uppercase">
                        GAME {index + 1}
                      </span>
                      <span className="font-mono text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800/50">
                        평균 점수차: <span className="font-bold text-emerald-400">{match.diff.toFixed(1)}점</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-11 items-center gap-2">
                      <div className="col-span-5 bg-slate-950/80 p-4 rounded-xl border border-slate-800/60 text-center space-y-2 hover:border-slate-700 transition-colors">
                        <div className="text-[10px] text-blue-400 font-bold tracking-wider uppercase">TEAM A</div>
                        <div className="font-bold text-sm text-slate-100">
                          {match.team1.player1.name} & {match.team1.player2.name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {match.team1.player1.grade}({match.team1.player1.adjustedRating}) + {match.team1.player2.grade}({match.team1.player2.adjustedRating})
                        </div>
                        <div className="pt-1.5 border-t border-slate-900 text-[11px] text-slate-400 font-semibold font-mono">
                          평균: {match.team1.avgRating.toFixed(1)}
                        </div>
                      </div>

                      <div className="col-span-1 text-center font-black text-blue-500 text-base tracking-widest animate-pulse">
                        VS
                      </div>

                      <div className="col-span-5 bg-slate-950/80 p-4 rounded-xl border border-slate-800/60 text-center space-y-2 hover:border-slate-700 transition-colors">
                        <div className="text-[10px] text-pink-400 font-bold tracking-wider uppercase">TEAM B</div>
                        <div className="font-bold text-sm text-slate-100">
                          {match.team2.player1.name} & {match.team2.player2.name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {match.team2.player1.grade}({match.team2.player1.adjustedRating}) + {match.team2.player2.grade}({match.team2.player2.adjustedRating})
                        </div>
                        <div className="pt-1.5 border-t border-slate-900 text-[11px] text-slate-400 font-semibold font-mono">
                          평균: {match.team2.avgRating.toFixed(1)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex-1 w-full overflow-auto border border-slate-800/60 rounded-2xl bg-slate-900/10 p-6 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
                <div className="flex justify-start gap-4 select-none py-6 w-fit mx-auto min-h-[500px]">
                  
                  <div className="flex flex-col justify-around gap-6 py-4">
                    {leftMatches.map((match: Match, index: number) => (
                      <div
                        key={`left-match-${match.id}`}
                        className="w-[250px] bg-slate-900/60 border border-slate-800 rounded-xl p-4 shadow-lg text-center relative hover:border-slate-700 transition-colors"
                      >
                        <div className="text-[10px] font-extrabold text-blue-400 tracking-wider mb-2 pb-1 border-b border-slate-800/80">
                          LEFT SIDE - GAME {index * 2 + 1}
                        </div>
                        <div className="space-y-1.5">
                          <div className="bg-slate-950 p-2 rounded border border-slate-800/40 text-xs">
                            <span className="text-[9px] text-blue-400 block font-semibold">TEAM A</span>
                            <span className="font-bold text-slate-200">{match.team1.player1.name} / {match.team1.player2.name}</span>
                            <span className="text-[9px] text-slate-500 block font-mono">평균: {match.team1.avgRating.toFixed(1)}</span>
                          </div>
                          <div className="text-[9px] text-slate-660 font-bold font-mono">VS</div>
                          <div className="bg-slate-950 p-2 rounded border border-slate-800/40 text-xs">
                            <span className="text-[9px] text-pink-400 block font-semibold">TEAM B</span>
                            <span className="font-bold text-slate-200">{match.team2.player1.name} / {match.team2.player2.name}</span>
                            <span className="text-[9px] text-slate-500 block font-mono">평균: {match.team2.avgRating.toFixed(1)}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col justify-around h-full py-16 pointer-events-none">
                    {Array.from({ length: Math.max(1, Math.ceil(leftMatches.length / 2)) }).map((_, idx) => (
                      <div key={`line-l-${idx}`} className="flex items-center">
                        <div className="w-8 h-[2px] bg-gradient-to-r from-blue-500/80 to-indigo-500/80 shadow-[0_0_8px_#3b82f6]"></div>
                        <div className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse shadow-[0_0_8px_#6366f1]"></div>
                        <div className="w-8 h-[2px] bg-gradient-to-r from-indigo-500/80 to-purple-500/80 shadow-[0_0_8px_#a855f7]"></div>
                      </div>
                    ))}
                  </div>

                  {resultMatches.length >= 4 ? (
                    <>
                      <div className="flex flex-col justify-around gap-12 py-4">
                        {Array.from({ length: Math.max(1, Math.ceil(resultMatches.length / 4)) }).map((_, idx) => (
                          <div
                            key={`sf-left-${idx}`}
                            className="w-[250px] bg-slate-900/40 border border-indigo-900/50 rounded-xl p-4 shadow-lg text-center"
                          >
                            <div className="text-[10px] font-extrabold text-indigo-400 tracking-wider mb-2 pb-1 border-b border-indigo-950">
                              준결승전 (SEMIFINALS) A
                            </div>
                            <div className="space-y-2">
                              <div className="bg-slate-950/80 p-2.5 rounded border border-indigo-900/20 text-xs text-slate-400 font-medium">
                                🏆 Left Game {idx * 4 + 1} 승리 팀
                              </div>
                              <div className="text-[9px] text-slate-660 font-bold font-mono">VS</div>
                              <div className="bg-slate-950/80 p-2.5 rounded border border-indigo-900/20 text-xs text-slate-400 font-medium">
                                🏆 Left Game {idx * 4 + 3} 승리 팀
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-col justify-around h-full py-20 pointer-events-none">
                        <div className="flex items-center">
                          <div className="w-8 h-[2px] bg-gradient-to-r from-indigo-500/80 to-purple-500/80 shadow-[0_0_8px_#818cf8]"></div>
                          <div className="w-2 h-2 rounded-full bg-purple-400 animate-ping shadow-[0_0_8px_#a855f7]"></div>
                          <div className="w-8 h-[2px] bg-gradient-to-r from-purple-500/80 to-blue-500/80 shadow-[0_0_8px_#3b82f6]"></div>
                        </div>
                      </div>
                    </>
                  ) : null}

                  <div className="w-[280px] bg-gradient-to-b from-indigo-950/60 to-slate-950 border border-indigo-500/40 rounded-2xl p-5 shadow-2xl text-center relative border-glow my-auto">
                    <div className="absolute -top-3 left-1/2 transform -translate-x-1/2 bg-blue-500 text-white text-[9px] font-bold px-3 py-0.5 rounded-full uppercase tracking-widest shadow-md">
                      FINALS
                    </div>
                    <div className="text-xs font-black text-indigo-300 tracking-wider mb-4 mt-1">
                      대망의 결승전 (Center)
                    </div>
                    <div className="space-y-3">
                      <div className="bg-slate-900/80 p-3 rounded-lg border border-indigo-500/15 text-xs text-slate-200 font-bold shadow-inner">
                        {resultMatches.length >= 4 ? "🏆 준결승전 A 승자" : "🏆 Left Game 1 승리 팀"}
                      </div>
                      <div className="text-xs font-black text-blue-500 py-1">VS</div>
                      <div className="bg-slate-900/80 p-3 rounded-lg border border-indigo-500/15 text-xs text-slate-200 font-bold shadow-inner">
                        {resultMatches.length >= 4 ? "🏆 준결승전 B 승자" : "🏆 Right Game 2 승리 팀"}
                      </div>
                    </div>
                  </div>

                  {resultMatches.length >= 4 ? (
                    <>
                      <div className="flex flex-col justify-around h-full py-20 pointer-events-none">
                        <div className="flex items-center">
                          <div className="w-8 h-[2px] bg-gradient-to-r from-blue-500/80 to-purple-500/80 shadow-[0_0_8px_#3b82f6]"></div>
                          <div className="w-2 h-2 rounded-full bg-purple-400 animate-ping shadow-[0_0_8px_#a855f7]"></div>
                          <div className="w-8 h-[2px] bg-gradient-to-r from-purple-500/80 to-indigo-500/80 shadow-[0_0_8px_#818cf8]"></div>
                        </div>
                      </div>
                      <div className="flex flex-col justify-around gap-12 py-4">
                        {Array.from({ length: Math.max(1, Math.ceil(resultMatches.length / 4)) }).map((_, idx) => (
                          <div
                            key={`sf-right-${idx}`}
                            className="w-[250px] bg-slate-900/40 border border-indigo-900/50 rounded-xl p-4 shadow-lg text-center"
                          >
                            <div className="text-[10px] font-extrabold text-indigo-400 tracking-wider mb-2 pb-1 border-b border-indigo-950">
                              준결승전 (SEMIFINALS) B
                            </div>
                            <div className="space-y-2">
                              <div className="bg-slate-950/80 p-2.5 rounded border border-indigo-900/20 text-xs text-slate-400 font-medium">
                                🏆 Right Game {idx * 4 + 2} 승리 팀
                              </div>
                              <div className="text-[9px] text-slate-660 font-bold font-mono">VS</div>
                              <div className="bg-slate-950/80 p-2.5 rounded border border-indigo-900/20 text-xs text-slate-400 font-medium">
                                🏆 Right Game {idx * 4 + 4} 승리 팀
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : null}

                  <div className="flex flex-col justify-around h-full py-16 pointer-events-none">
                    {Array.from({ length: Math.max(1, Math.ceil(rightMatches.length / 2)) }).map((_, idx) => (
                      <div key={`line-r-${idx}`} className="flex items-center">
                        <div className="w-8 h-[2px] bg-gradient-to-r from-purple-500/80 to-indigo-500/80 shadow-[0_0_8px_#a855f7]"></div>
                        <div className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse shadow-[0_0_8px_#6366f1]"></div>
                        <div className="w-8 h-[2px] bg-gradient-to-r from-indigo-500/80 to-blue-500/80 shadow-[0_0_8px_#3b82f6]"></div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col justify-around gap-6 py-4">
                    {rightMatches.map((match: Match, index: number) => (
                      <div
                        key={`right-match-${match.id}`}
                        className="w-[250px] bg-slate-900/60 border border-slate-800 rounded-xl p-4 shadow-lg text-center relative hover:border-slate-700 transition-colors"
                      >
                        <div className="text-[10px] font-extrabold text-pink-400 tracking-wider mb-2 pb-1 border-b border-slate-800/80">
                          RIGHT SIDE - GAME {index * 2 + 2}
                        </div>
                        <div className="space-y-1.5">
                          <div className="bg-slate-950 p-2 rounded border border-slate-800/40 text-xs">
                            <span className="text-[9px] text-blue-400 block font-semibold">TEAM A</span>
                            <span className="font-bold text-slate-200">{match.team1.player1.name} / {match.team1.player2.name}</span>
                            <span className="text-[9px] text-slate-500 block font-mono">평균: {match.team1.avgRating.toFixed(1)}</span>
                          </div>
                          <div className="text-[9px] text-slate-660 font-bold font-mono">VS</div>
                          <div className="bg-slate-950 p-2 rounded border border-slate-800/40 text-xs">
                            <span className="text-[9px] text-pink-400 block font-semibold">TEAM B</span>
                            <span className="font-bold text-slate-200">{match.team2.player1.name} / {match.team2.player2.name}</span>
                            <span className="text-[9px] text-slate-500 block font-mono">평균: {match.team2.avgRating.toFixed(1)}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                </div>
              </div>
            )}
          </div>
        </main>

        <footer className="px-6 py-2 bg-slate-950 border-t border-slate-900 text-[11px] text-slate-500 flex justify-between select-none font-mono">
          <span>대진표 결과 출력 모드 ({viewType === "list" ? "목록" : "대진표 Tree"})</span>
          <span>GameMatch System v0.1.0</span>
        </footer>
      </div>
    );
  }

  // =========================================================================
  // [H] 렌더링 분기 3: 메인 관리자 창 화면 (1600 * 1200 전용 레이아웃)
  // =========================================================================
  return (
    <div className="flex flex-col w-screen h-screen bg-slate-950 text-slate-100 overflow-hidden font-sans border border-slate-800 rounded-lg shadow-2xl">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleBrowserFileChange}
        accept=".csv"
        className="hidden"
      />

      {/* 1. 상단 타이틀바 */}
      <header className="titlebar-drag-region flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800 select-none">
        <div className="flex items-center space-x-2">
          <span className={`w-2.5 h-2.5 rounded-full ${isTauri ? "bg-blue-500" : "bg-emerald-500"} animate-pulse`}></span>
          <span className="font-bold text-xs tracking-wider text-slate-300">
            BADMINTON MATCHMAKER {isTauri ? "(DESKTOP)" : "(WEB-STANDALONE)"}
          </span>
        </div>
        
        <div className="text-xs text-slate-400 max-w-xs truncate px-3 py-1 bg-slate-950/80 rounded-md border border-slate-800/60 font-mono">
          📁 파일: {csvFilePath ? csvFilePath : "로컬 브라우저 세션"}
        </div>

        <div className="no-drag flex items-center space-x-1">
          <button onClick={handleMinimize} className="p-1 px-3 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors text-xs">―</button>
          <button onClick={handleMaximize} className="p-1 px-3 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors text-xs">{isFullscreen ? "❐" : "⬜"}</button>
          <button onClick={handleClose} className="p-1 px-3 rounded hover:bg-rose-600/90 text-slate-400 hover:text-white transition-colors text-xs">✕</button>
        </div>
      </header>

      {/* 2. 서브 헤더 - CSV 제어판 */}
      <div className="flex items-center justify-between px-6 py-3 bg-slate-900/50 backdrop-blur-md border-b border-slate-800/80">
        <div className="flex items-center space-x-2">
          <span className="text-sm font-semibold text-slate-300">현재 워크시트:</span>
          <span className="text-sm font-bold text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">{csvFileName}</span>
        </div>
        <div className="flex space-x-2">
          <button
            onClick={handleLoadCsvClick}
            className="flex items-center space-x-1.5 px-4 py-1.5 bg-slate-800 hover:bg-slate-700 active:scale-95 text-xs text-slate-200 font-medium rounded-lg border border-slate-700 transition-all cursor-pointer"
          >
            📥 CSV 불러오기
          </button>
          <button
            onClick={handleSaveCsv}
            className="flex items-center space-x-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-500 active:scale-95 text-xs text-white font-medium rounded-lg shadow-lg shadow-blue-500/10 transition-all cursor-pointer"
          >
            💾 CSV 저장하기
          </button>
        </div>
      </div>

      {/* 3. 메인 작업 레이아웃 */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* 3-A. 좌측 사이드바 */}
        <aside className="w-80 bg-slate-900/30 border-r border-slate-800 p-5 overflow-y-auto flex flex-col justify-between">
          <div className="bg-slate-900/40 border border-slate-800/80 p-4 rounded-xl space-y-3.5">
            <h3 className="text-xs font-bold text-slate-300 tracking-wider uppercase flex items-center space-x-1.5">
              <span>🏸 대진표 생성 제어</span>
            </h3>
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="text-slate-400">선택된 선수:</span>
              <span className="font-bold text-blue-400 font-mono text-sm">{selectedUserIds.size} 명</span>
            </div>
            <button
              onClick={generateBadmintonMatches}
              className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:scale-98 text-white text-xs font-bold rounded-lg shadow-lg shadow-blue-500/20 transition-all cursor-pointer"
            >
              🏸 복식 대진표 생성 (새창)
            </button>
          </div>

          <div className="bg-slate-900/20 border border-slate-850/80 p-4 rounded-xl space-y-4">
            <div>
              <h4 className="text-xs font-bold text-slate-200 tracking-wider uppercase">
                👤 선수 데이터 관리
              </h4>
              <p className="text-[10px] text-slate-400 mt-1">
                새로운 선수를 추가하거나 등록 정보를 편집할 때는 독립된 팝업 창을 기동합니다.
              </p>
            </div>
            <button
              onClick={() => handleOpenUserForm()}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 active:scale-98 text-white text-xs font-bold rounded-lg shadow-lg shadow-blue-500/10 border border-blue-500/20 transition-all cursor-pointer"
            >
              👤 신규 사용자 등록 (새창)
            </button>
          </div>
        </aside>

        {/* 3-B. 우측 메인 영역 */}
        <main className="flex-1 flex flex-col overflow-hidden bg-slate-950/40">
          <div className="px-6 py-4 flex items-center justify-between border-b border-slate-800 bg-slate-900/10">
            <div className="text-sm font-bold text-slate-300 flex items-center space-x-2">
              <span>선수단 현황</span>
              <span className="text-xs bg-slate-800 text-slate-400 px-2 py-0.5 rounded font-mono">
                총 {users.length}명
              </span>
            </div>
            <div className="w-64">
              <input
                type="text"
                placeholder="이름, 학번, 급수 검색..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3 py-1.5 text-xs text-slate-300 transition-all outline-none"
              />
            </div>
          </div>

          {/* 다중 중복 필터 제어 바 */}
          <div className="px-6 py-3 bg-slate-900/10 border-b border-slate-800/40 flex flex-wrap gap-4 items-center text-xs">
            {/* 성별 다중 필터 */}
            <div className="flex items-center space-x-2">
              <span className="text-slate-400 font-bold">성별:</span>
              <div className="flex bg-slate-950 p-0.5 rounded border border-slate-850">
                {(["남", "여"] as const).map((g) => {
                  const active = filterGenders.has(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        const next = new Set(filterGenders);
                        if (next.has(g)) next.delete(g);
                        else next.add(g);
                        setFilterGenders(next);
                      }}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                        active ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 팀 다중 필터 */}
            <div className="flex items-center space-x-2">
              <span className="text-slate-400 font-bold">팀:</span>
              <div className="flex bg-slate-950 p-0.5 rounded border border-slate-850">
                {(["청팀", "백팀"] as const).map((t) => {
                  const active = filterTeams.has(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        const next = new Set(filterTeams);
                        if (next.has(t)) next.delete(t);
                        else next.add(t);
                        setFilterTeams(next);
                      }}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all cursor-pointer ${
                        active
                          ? t === "청팀"
                            ? "bg-blue-600 text-white"
                            : "bg-slate-700 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 그룹 다중 필터 */}
            <div className="flex items-center space-x-2">
              <span className="text-slate-400 font-bold">그룹:</span>
              <div className="flex flex-wrap bg-slate-950 p-0.5 rounded border border-slate-850 gap-0.5">
                {(["1그룹", "2그룹", "3그룹", "4그룹", "5그룹", "6그룹"] as const).map((grp) => {
                  const active = filterGroups.has(grp);
                  return (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => {
                        const next = new Set(filterGroups);
                        if (next.has(grp)) next.delete(grp);
                        else next.add(grp);
                        setFilterGroups(next);
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-all cursor-pointer ${
                        active ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {grp}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 필터 초기화 버튼 */}
            {(filterGenders.size > 0 || filterTeams.size > 0 || filterGroups.size > 0) && (
              <button
                type="button"
                onClick={() => {
                  setFilterGenders(new Set());
                  setFilterTeams(new Set());
                  setFilterGroups(new Set());
                }}
                className="ml-auto text-[11px] text-rose-400 hover:text-rose-300 font-bold cursor-pointer transition-colors"
              >
                🔄 필터 초기화
              </button>
            )}
          </div>

          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-900 text-slate-400 text-[11px] font-bold tracking-wider uppercase border-b border-slate-800 z-10 select-none">
                <tr>
                  <th className="p-4 w-12 text-center">
                    <input
                      type="checkbox"
                      onChange={handleSelectAll}
                      checked={filteredUsers.length > 0 && selectedUserIds.size === filteredUsers.length}
                      className="rounded border-slate-800 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                  </th>
                  <th className="p-4 cursor-pointer hover:text-slate-200 transition-colors" onClick={() => handleSort("studentId")}>
                    학번 {sortKey === "studentId" ? (sortDirection === "asc" ? "▲" : "▼") : ""}
                  </th>
                  <th className="p-4 cursor-pointer hover:text-slate-200 transition-colors" onClick={() => handleSort("name")}>
                    이름 {sortKey === "name" ? (sortDirection === "asc" ? "▲" : "▼") : ""}
                  </th>
                  <th className="p-4 cursor-pointer hover:text-slate-200 transition-colors" onClick={() => handleSort("gender")}>
                    성별 {sortKey === "gender" ? (sortDirection === "asc" ? "▲" : "▼") : ""}
                  </th>
                  <th className="p-4 cursor-pointer hover:text-slate-200 transition-colors" onClick={() => handleSort("birthYear")}>
                    나이 {sortKey === "birthYear" ? (sortDirection === "asc" ? "▲" : "▼") : ""}
                  </th>
                  <th className="p-4 cursor-pointer hover:text-slate-200 transition-colors" onClick={() => handleSort("grade")}>
                    급수 {sortKey === "grade" ? (sortDirection === "asc" ? "▲" : "▼") : ""}
                  </th>
                  <th className="p-4 cursor-pointer hover:text-slate-200 transition-colors" onClick={() => handleSort("team")}>
                    팀 {sortKey === "team" ? (sortDirection === "asc" ? "▲" : "▼") : ""}
                  </th>
                  <th className="p-4 cursor-pointer hover:text-slate-200 transition-colors" onClick={() => handleSort("group")}>
                    그룹 {sortKey === "group" ? (sortDirection === "asc" ? "▲" : "▼") : ""}
                  </th>
                  <th className="p-4 cursor-pointer hover:text-slate-200 transition-colors" onClick={() => handleSort("ratingScore")}>
                    등급 점수 {sortKey === "ratingScore" ? (sortDirection === "asc" ? "▲" : "▼") : ""}
                  </th>
                  <th className="p-4 cursor-pointer hover:text-slate-200 transition-colors" onClick={() => handleSort("adjustedRating")}>
                    보정 점수 {sortKey === "adjustedRating" ? (sortDirection === "asc" ? "▲" : "▼") : ""}
                  </th>
                  <th className="p-4 text-right pr-6">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40 text-xs text-slate-300">
                {sortedUsers.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="text-center p-10 text-slate-500 font-semibold">
                      등록된 사용자 정보가 없거나 검색 결과가 존재하지 않습니다.
                    </td>
                  </tr>
                ) : (
                  sortedUsers.map((user) => {
                    const isSelected = selectedUserIds.has(user.id);
                    return (
                      <tr
                        key={user.id}
                        className={`hover:bg-slate-900/30 transition-colors ${
                          isSelected ? "bg-blue-900/10 hover:bg-blue-900/20" : ""
                        }`}
                      >
                        <td className="p-4 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleSelectUser(user.id)}
                            className="rounded border-slate-800 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                        </td>
                        <td className="p-4 font-mono font-medium text-slate-400">{user.studentId}</td>
                        <td className="p-4 font-semibold text-slate-100">{user.name}</td>
                        <td className="p-4">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              user.gender === "남"
                                ? "bg-blue-500/10 text-blue-400 border border-blue-500/15"
                                : "bg-pink-500/10 text-pink-400 border border-pink-500/15"
                            }`}
                          >
                            {user.gender}
                          </span>
                        </td>
                        <td className="p-4 text-slate-400">{calculateAge(user.birthYear)}세</td>
                        <td className="p-4">
                          <span className="font-semibold text-slate-200 bg-slate-800/80 px-2 py-0.5 rounded border border-slate-700/50">
                            {user.grade}
                          </span>
                        </td>
                        <td className="p-4">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              user.team === "청팀"
                                ? "bg-blue-600/20 text-blue-400 border border-blue-500/20"
                                : "bg-slate-700/20 text-slate-300 border border-slate-600/20"
                            }`}
                          >
                            {user.team || "청팀"}
                          </span>
                        </td>
                        <td className="p-4">
                          <span className="font-semibold text-slate-300 bg-slate-900/80 px-2 py-0.5 rounded border border-slate-800">
                            {user.group || "1그룹"}
                          </span>
                        </td>
                        <td className="p-4 font-mono text-slate-400">{user.ratingScore}</td>
                        <td className="p-4 font-mono font-bold text-blue-400">{user.adjustedRating}</td>
                        <td className="p-4 text-right pr-6 space-x-1">
                          <button
                            onClick={() => handleOpenUserForm(user.id)}
                            className="p-1 px-2 hover:bg-slate-800 text-slate-400 hover:text-blue-400 rounded transition-all cursor-pointer"
                            title="수정"
                          >
                            ✏️ 수정
                          </button>
                          <button
                            onClick={() => handleDeleteUser(user.id)}
                            className="p-1 px-2 hover:bg-rose-950/30 text-slate-500 hover:text-rose-400 rounded transition-all cursor-pointer"
                            title="삭제"
                          >
                            🗑️ 삭제
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </main>
      </div>

      <footer className="px-4 py-1.5 bg-slate-950 border-t border-slate-900 text-[11px] text-slate-500 flex justify-between select-none font-mono">
        <span>Tauri + React + Tailwind v4 데스크톱 프레임워크</span>
        <span>기준연도: {CURRENT_YEAR}년 (30세 이상 연도당 -1점 감점 자동화 적용)</span>
      </footer>
    </div>
  );
}
