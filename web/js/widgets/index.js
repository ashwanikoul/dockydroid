import { renderCalendarWidget } from './calendar.js';
import { renderWeatherWidget } from './weather.js';
import { renderWhiteboardWidget } from './whiteboard.js';
import {
  renderRemindersWidget,
  renderChoresWidget,
  renderGroceriesWidget,
  renderMealsWidget,
  renderNotesWidget
} from './household.js';
import {
  renderCountdownWidget,
  renderTimerWidget,
  renderSmartHomeWidget,
  renderPhotosWidget,
  renderTriviaWidget,
  renderMirrorWidget
} from './utilities.js';

export const WIDGET_RENDERERS = {
  calendar: renderCalendarWidget,
  weather: renderWeatherWidget,
  whiteboard: renderWhiteboardWidget,
  reminders: renderRemindersWidget,
  chores: renderChoresWidget,
  groceries: renderGroceriesWidget,
  meals: renderMealsWidget,
  notes: renderNotesWidget,
  countdown: renderCountdownWidget,
  timer: renderTimerWidget,
  smarthome: renderSmartHomeWidget,
  photos: renderPhotosWidget,
  trivia: renderTriviaWidget,
  mirror: renderMirrorWidget
};
