export type UserId = string;

export type Category = "workout" | "stretch" | "weight" | "meal" | "calories";
export type PostKind = Category | "milestone";
export type Group = "fitness" | "food";

export type Muscle =
  | "chest"
  | "back"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "forearms"
  | "core"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves"
  | "hips"
  | "neck"
  | "cardio"
  | "full-body";

export type Equipment =
  | "barbell"
  | "dumbbell"
  | "machine"
  | "cable"
  | "bodyweight"
  | "kettlebell"
  | "band"
  | "ez-bar"
  | "medicine-ball"
  | "stability-ball"
  | "foam-roller"
  | "cardio-machine"
  | "other"
  | "none";

export type ExerciseCategory = "strength" | "cardio" | "bodyweight" | "mobility" | "plyometrics" | "olympic";
export type ExerciseLevel = "beginner" | "intermediate" | "expert";
export type TrackingMetric = "weight-reps" | "reps" | "duration" | "distance-duration";

export interface Exercise {
  id: string;
  name: string;
  /** Other names people search for. */
  aliases?: string[];
  primary: Muscle[];
  secondary: Muscle[];
  equipment: Equipment;
  category: ExerciseCategory;
  metric: TrackingMetric;
  level?: ExerciseLevel | null;
  mechanic?: "compound" | "isolation" | null;
  /** The everyday short list, shown before the long tail. */
  common?: boolean;
  custom?: boolean;
  createdBy?: UserId | null;
  archived?: boolean;
}

export interface Stretch {
  id: string;
  name: string;
  aliases?: string[];
  /** What it stretches, the main area first. */
  areas: Muscle[];
  holdSec: number;
  perSide: boolean;
  common?: boolean;
  custom?: boolean;
  createdBy?: UserId | null;
  archived?: boolean;
}

export interface User {
  id: UserId;
  name: string;
  handle: string;
  relation: string;
  bio: string;
  hue: number;
  avatar?: string | null;
  joined: string; // ISO date
  heightIn?: number | null;
  /** "+15550100123", for texting them. Null for accounts from before sign-up asked for it. */
  phone?: string | null;
  /** Which numbers this member shares with the group. */
  privacy: { calories: boolean; height: boolean };
  focus: string; // short descriptor, e.g. "Walking + stretching"
  isAdmin: boolean;
  active: boolean;
}

export interface PrivacySettings {
  calories: boolean;
  height: boolean;
  steps: boolean;
  sleep: boolean;
  restDays: boolean;
  water: boolean;
}

export interface NotifySettings {
  mentions: boolean;
  comments: boolean;
  reactions: boolean;
  reminders: boolean;
  reminderHour: number;
}

export type Sex = "female" | "male";
export type Activity = "sitting" | "light" | "active" | "very";
export type MacroSplit = "balanced" | "protein" | "lowcarb" | "custom";
/** Grams. */
export interface Macros {
  protein: number;
  carbs: number;
  fat: number;
}

/** What the daily calorie target is worked out from. */
export interface Nutrition {
  sex: Sex | null;
  birthYear: number | null;
  activity: Activity;
  /** Calories a day above or below maintenance. Null until a plan is chosen. */
  adjust: number | null;
  /** Track protein, carbs and fat too. */
  macros: boolean;
  split: MacroSplit;
  grams: Macros | null;
}

/** The daily target and how it came about. Null maintenance = height or a weigh-in is missing. */
export interface Fuel {
  maintenance: number | null;
  target: number;
  weight: number | null;
  weighedAt: number | null;
  /** The plan asked for less than is sensible, so the target stops at a minimum. */
  floored: boolean;
  /** False for anyone growing or underweight: no deficit is offered. */
  canCut: boolean;
  macros: Macros | null;
}

export interface Training {
  restTimer: boolean;
  restSec: number;
}

/** One day of logged meals. */
export interface FoodDay {
  day: string;
  meals: number;
  /** The total from a "Daily calories" post, when there is one. */
  logged: number | null;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

/** The signed-in member, with their own settings. */
export interface Me extends Omit<User, "privacy"> {
  privacy: PrivacySettings;
  notify: NotifySettings;
  calorieTarget: number;
  fuel: Fuel;
  nutrition: Nutrition;
  training: Training;
  timezone: string;
  /** Saved look, validated by theme/appearance.ts before use. */
  appearance?: unknown;
  mustChangePassword: boolean;
  /** False until they finish or skip the setup questions. */
  setupDone: boolean;
}

export type SetKind = "normal" | "warmup";

export interface SetEntry {
  id: string;
  kind: SetKind;
  weight: number | null;
  reps: number | null;
  minutes?: number | null;
  distance?: number | null; // miles, for distance-duration exercises
  done: boolean;
}

export interface ExerciseEntry {
  id: string;
  exerciseId: string;
  note: string;
  sets: SetEntry[];
}

export interface WorkoutData {
  type: "workout";
  name: string;
  durationMin: number;
  exercises: ExerciseEntry[];
  /** Set by the server when the workout was started from a routine. */
  routineName?: string;
}

export interface StretchEntry {
  stretchId: string;
  holdSec: number;
  rounds: number;
}

export interface StretchData {
  type: "stretch";
  stretches: StretchEntry[];
  feel?: "tight" | "okay" | "loose";
}

export interface WeightData {
  type: "weight";
  value: number | null; // null when the author keeps the number private
  change?: number | null; // vs previous entry, computed by the server
  shareNumber: boolean;
}

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export interface FoodItem {
  id: string;
  name: string;
  calories: number;
  /** Grams, when known. */
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  amount?: string;
  /** Library foods only: the database id admin edits use. */
  dbId?: string;
  /** Library foods only: shelf in the food list (protein, fruit, takeout…). */
  category?: string;
}

export interface MealData {
  type: "meal";
  mealType: MealType;
  items: FoodItem[];
  /** Set by the server for other members when the author keeps calories private. */
  caloriesHidden?: boolean;
}

export interface CaloriesData {
  type: "calories";
  consumed: number | null; // null when private
  target: number | null;
  burned: number | null;
  shareNumber: boolean;
}

export interface MilestoneData {
  type: "milestone";
  variant: "goal" | "achievement" | "streak" | "pr" | "announcement";
  headline: string;
  detail: string;
  metric?: string;
  /** Badges on this post, oldest first: ones earned minutes apart share a post. */
  badges?: { name: string; description: string }[];
  /** How many of the last badges arrived with the latest change. */
  added?: number;
}

export type PostData =
  | WorkoutData
  | StretchData
  | WeightData
  | MealData
  | CaloriesData
  | MilestoneData;

export const REACTIONS = ["🔥", "💪", "👏", "❤️", "😂", "🎉"] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface Comment {
  id: string;
  userId: UserId;
  text: string;
  createdAt: number;
}

export interface Post {
  id: string;
  userId: UserId;
  kind: PostKind;
  /** When it happened (backdated posts move this back). */
  createdAt: number;
  postedAt?: number;
  editedAt?: number | null;
  title: string;
  caption?: string | null;
  photo?: string | null; // "art:<key>" for bundled illustrations, else /api/media/<key>
  /** Width and height in pixels, when known. */
  photoSize?: [number, number] | null;
  photoKey?: string | null;
  routineId?: string | null;
  data: PostData;
  reactions: Partial<Record<Reaction, UserId[]>>;
  comments: Comment[];
}

export interface ChatMessage {
  id: string;
  userId: UserId;
  text: string;
  createdAt: number;
  postRef?: string | null;
  routineRef?: string | null;
  /** The message this answers. `userId` is null once that message was deleted. */
  replyTo: { id: string; userId: UserId | null; text: string } | null;
  reactions: Partial<Record<Reaction, UserId[]>>;
}

export type GroupKind = "activities" | "miles" | "weeks";

/** What everyone has done together. Totals only: never who did how much. */
export interface GroupProgress {
  totals: { kind: GroupKind; value: number; next: number }[];
  /** Milestones the group has passed, newest first. */
  reached: { id: string; kind: GroupKind; target: number; at: number }[];
}

export interface SavedMeal {
  id: string;
  userId?: UserId;
  name: string;
  items: FoodItem[];
  shared?: boolean;
}

export interface RoutineItem {
  exerciseId: string;
  sets: number;
  reps: number | null;
  weight: number | null;
}

export interface Routine {
  id: string;
  name: string;
  ownerId: UserId;
  notes: string;
  items: RoutineItem[];
  exerciseIds: string[];
  shared: boolean;
}

export type GoalMetric = "weight" | "lift" | "workouts" | "stretches" | "meals" | "active_days" | "distance" | "steps" | "sleep" | "custom" | "checkin";

export interface Goal {
  id: string;
  userId: UserId;
  title: string;
  kind: "target" | "recurring" | "habit";
  metric: GoalMetric;
  exerciseId?: string | null;
  /** Null for other members when the owner keeps this number private (see `hidden`). */
  current: number | null;
  target: number | null;
  startValue?: number | null;
  hidden?: boolean;
  threshold?: number | null;
  unit: string;
  period?: "week" | "month" | null;
  periodLabel?: string;
  due?: string | null;
  isPublic: boolean;
  pct: number;
  done: boolean;
  checkedToday?: boolean;
  completedAt?: number | null;
  archived?: boolean;
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: "flame" | "dumbbell" | "stretch" | "salad" | "scale" | "medal" | "sunrise" | "users" | "trophy" | "footprints" | "calendar" | "zap" | "star" | "message";
  tier: "bronze" | "silver" | "gold";
}

export interface EarnedAchievement {
  achievementId: string;
  userId: UserId;
  earnedAt: string;
}

export interface DayActivity {
  date: string; // YYYY-MM-DD
  count: number;
  rest?: boolean;
}

export interface Notification {
  id: string;
  kind: "mention" | "comment" | "reaction" | "wave" | "reminder" | "achievement" | "goal" | "plan" | "join" | "announcement";
  actorId: UserId | null;
  postId: string | null;
  messageId: string | null;
  text: string;
  createdAt: number;
  read: boolean;
}

export interface Report {
  start: string;
  end: string;
  activeDays: number;
  workouts: number;
  stretches: number;
  weighIns: number;
  meals: number;
  workoutMinutes: number;
  volume: number;
  stretchMinutes: number;
  weightChange: number | null;
  avgCalories: number | null;
  daysUnderTarget: number | null;
}

export interface LiftPoint {
  date: string;
  t: number;
  heaviest: number;
  oneRm: number;
  volume: number;
}

export interface Dashboard {
  userId: UserId;
  today: string;
  streak: { current: number; longest: number };
  totals: Record<Category, number>;
  heatmap: DayActivity[];
  weight: { date: string; t: number; value: number }[];
  lifts: { exerciseId: string; name: string; /** A bodyweight move: the weights are what was added to it. */ added?: boolean; points: LiftPoint[]; sessions: number; best: number }[];
  calories: { date: string; consumed: number; target: number | null; burned: number | null }[];
  reports: { week: Report; lastWeek: Report; month: Report; lastMonth: Report };
  loggedToday: boolean;
}

export interface DailyMetric {
  day: string;
  steps: number | null;
  sleepHours: number | null;
  waterGlasses: number | null;
  restDay: boolean;
}

export interface CalendarPlan {
  id: string;
  userId: UserId;
  title: string;
  kind: "workout" | "stretch" | "cardio" | "rest" | "other";
  startDay: string;
  repeat: "none" | "weekly";
  weekdays: number[];
  untilDay: string | null;
  routineId: string | null;
  /** "17:30", or null for any time that day. */
  startTime: string | null;
  /** Exercises of a workout scheduled from the logger. Only its owner gets them. */
  items?: RoutineItem[] | null;
  /** Days it was logged from the plan, or ticked off by hand. */
  doneDays: string[];
  /** Days a weekly plan leaves out. */
  skipDays: string[];
  /** Someone else's plan that I joined. */
  joined: boolean;
  notes: string;
}

/** The next time one of my plans comes up. */
export interface UpcomingPlan {
  planId: string;
  title: string;
  kind: CalendarPlan["kind"];
  day: string;
  startTime: string | null;
  routineId: string | null;
  exercises: number;
}

/** A plan on one of its days. */
export interface DayPlan {
  id: string;
  userId: UserId;
  title: string;
  kind: CalendarPlan["kind"];
  routineId: string | null;
  startTime: string | null;
  notes: string;
  weekly: boolean;
  /** Ticked off, or a past day with something of its kind logged. */
  done: boolean;
  /** Ticked off by hand or by logging from it, so it can be unticked. */
  ticked: boolean;
  /** Who else is in. Empty when it's one person's plan. */
  going: UserId[];
}

export interface DayPost {
  id: string;
  userId: UserId;
  kind: PostKind;
  title: string;
  at: number;
}

export interface CalendarDay {
  posts: DayPost[];
  plans: DayPlan[];
  rest: boolean;
}

/** Some days of one member's calendar, or of the whole group's. */
export interface CalendarWindow {
  from: string;
  to: string;
  today: string;
  days: Record<string, CalendarDay>;
  /** The plans behind the days. Only on one member's calendar. */
  plans?: CalendarPlan[];
}
