import { Transform } from 'class-transformer';
import {
  ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsString,
  IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf, ValidateBy, IsISO8601,
} from 'class-validator';
import { isDate, isTimezone } from './planner-calendar';
import { Frequency, ReminderStatus, TaskPriority, TaskStatus } from './planner.types';

const optional = () => ValidateIf((_object, value) => value !== undefined);
const nullable = () => ValidateIf((_object, value) => value !== undefined && value !== null);
const trim = () => Transform(({ value }) => typeof value === 'string' ? value.trim() : value);
const uuid = () => Transform(({ value }) => typeof value === 'string' ? value.toLowerCase() : value);
const queryNumber = () => Transform(({ value }) =>
  typeof value === 'string' && /^\d{1,5}$/.test(value) ? Number(value) : value);
const dateOnly = () => ValidateBy({
  name: 'plannerDate', validator: { validate: isDate, defaultMessage: (args) => `${args?.property} phải là ngày YYYY-MM-DD hợp lệ.` },
});
const timezone = () => ValidateBy({
  name: 'plannerTimezone', validator: { validate: isTimezone, defaultMessage: () => 'Timezone IANA không hợp lệ.' },
});
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/;
const instant = /^(?!0000)\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/;
const noNul = /^[^\0]*$/;

export class TimezoneQuery {
  @optional() @timezone() timezone?: string;
}

export class DateQuery {
  @dateOnly() date!: string;
}

export class RangeQuery {
  @dateOnly() from!: string;
  @dateOnly() to!: string;
}

export class MonthQuery {
  @queryNumber() @IsInt() @Min(1) @Max(9999) year!: number;
  @queryNumber() @IsInt() @Min(1) @Max(12) month!: number;
  @optional() @IsIn(['true', 'false']) includeAdjacent?: 'true' | 'false';
}

export class PageQuery {
  @optional() @queryNumber() @IsInt() @Min(1) @Max(1000) page?: number;
  @optional() @queryNumber() @IsInt() @Min(1) @Max(100) limit?: number;
}

export class TaskQuery extends PageQuery {
  @optional() @dateOnly() from?: string;
  @optional() @dateOnly() to?: string;
  @optional() @IsEnum(TaskStatus) status?: TaskStatus;
  @optional() @IsEnum(TaskPriority) priority?: TaskPriority;
  @optional() @uuid() @IsUUID() categoryId?: string;
  @optional() @IsIn(['true', 'false']) overdue?: 'true' | 'false';
  @optional() @trim() @IsString() @MaxLength(120) @Matches(noNul) q?: string;
}

export class TaskFields {
  @nullable() @IsString() @MaxLength(10_000) @Matches(noNul) description?: string | null;
  @nullable() @uuid() @IsUUID() categoryId?: string | null;
  @optional() @dateOnly() plannedDate?: string;
  @nullable() @Matches(clock) startTime?: string | null;
  @nullable() @Matches(clock) endTime?: string | null;
  @nullable() @Matches(instant) @IsISO8601({ strict: true }) dueAt?: string | null;
  @optional() @IsEnum(TaskStatus) status?: TaskStatus;
  @optional() @IsEnum(TaskPriority) priority?: TaskPriority;
}

export class CreateTaskDto extends TaskFields {
  @trim() @IsString() @Length(1, 255) @Matches(noNul) title!: string;
}

export class UpdateTaskDto extends TaskFields {
  @optional() @trim() @IsString() @Length(1, 255) @Matches(noNul) title?: string;
}

export class StatusDto {
  @IsEnum(TaskStatus) status!: TaskStatus;
}

export class MoveTaskDto {
  @dateOnly() plannedDate!: string;
}

export class DuplicateTaskDto {
  @optional() @dateOnly() plannedDate?: string;
}

export class OrderDto {
  @Transform(({ value }) => Array.isArray(value)
    ? value.map((item: unknown) => typeof item === 'string' ? item.toLowerCase() : item) : value)
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(200) @ArrayUnique() @IsUUID(undefined, { each: true })
  ids!: string[];
}

export class TaskOrderDto extends OrderDto {
  @dateOnly() plannedDate!: string;
}

export class DailyPlanDto {
  @nullable() @trim() @IsString() @MaxLength(255) @Matches(noNul) mainFocus?: string | null;
  @nullable() @IsString() @MaxLength(10_000) @Matches(noNul) dailyNote?: string | null;
  @nullable() @IsString() @MaxLength(10_000) @Matches(noNul) reflection?: string | null;
}

export class CategoryFields {
  @optional() @Matches(/^#[0-9a-fA-F]{6}$/) color?: string;
  @nullable() @Matches(/^[a-z][a-z0-9_-]{0,49}$/) icon?: string | null;
}

export class CreateCategoryDto extends CategoryFields {
  @trim() @IsString() @Length(1, 100) @Matches(noNul) name!: string;
}

export class UpdateCategoryDto extends CategoryFields {
  @optional() @trim() @IsString() @Length(1, 100) @Matches(noNul) name?: string;
}

export class CreateSubtaskDto {
  @trim() @IsString() @Length(1, 255) @Matches(noNul) title!: string;
}

export class UpdateSubtaskDto {
  @optional() @trim() @IsString() @Length(1, 255) @Matches(noNul) title?: string;
  @optional() @IsBoolean() isCompleted?: boolean;
}

export class RecurrenceFields {
  @optional() @IsInt() @Min(1) @Max(365) repeatInterval?: number;
  @nullable() @IsArray() @ArrayNotEmpty() @ArrayMaxSize(7) @ArrayUnique()
  @IsInt({ each: true }) @Min(1, { each: true }) @Max(7, { each: true }) daysOfWeek?: number[] | null;
  @nullable() @dateOnly() endDate?: string | null;
  @optional() @timezone() timezone?: string;
}

export class CreateRecurrenceDto extends RecurrenceFields {
  @uuid() @IsUUID() taskId!: string;
  @IsEnum(Frequency) frequency!: Frequency;
}

export class UpdateRecurrenceDto extends RecurrenceFields {
  @optional() @IsEnum(Frequency) frequency?: Frequency;
  @optional() @IsBoolean() isActive?: boolean;
}

export class CreateReminderDto {
  @uuid() @IsUUID() taskId!: string;
  @Matches(instant) @IsISO8601({ strict: true }) remindAt!: string;
  @optional() @IsIn(['IN_APP']) channel?: 'IN_APP';
}

export class UpdateReminderDto {
  @Matches(instant) @IsISO8601({ strict: true }) remindAt!: string;
}

export class ReminderQuery extends PageQuery {
  @optional() @uuid() @IsUUID() taskId?: string;
  @optional() @IsEnum(ReminderStatus) status?: ReminderStatus;
  @optional() @Matches(instant) @IsISO8601({ strict: true }) sentAfter?: string;
}
