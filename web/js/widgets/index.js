import { renderCalendarWidget } from './calendar.js?v=1.0.4';
import { renderWeatherWidget } from './weather.js?v=1.0.4';
import { renderWhiteboardWidget } from './whiteboard.js?v=1.0.4';
import {
  renderRemindersWidget,
  renderChoresWidget,
  renderGroceriesWidget,
  renderMealsWidget,
  renderNotesWidget
} from './household.js?v=1.0.4';
import {
  renderCountdownWidget,
  renderTimerWidget,
  renderSmartHomeWidget,
  renderPhotosWidget,
  renderTriviaWidget,
  renderMirrorWidget
} from './utilities.js?v=1.0.4';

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
