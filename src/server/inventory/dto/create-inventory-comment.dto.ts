import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { COMMENT_MAX_LENGTH } from '@/lib/inventory/comments';

export class CreateInventoryCommentDto {
  /** Trimmed first, so a comment of only spaces is empty and refused. */
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(COMMENT_MAX_LENGTH)
  body!: string;

  // BranchGuard stamps a scoped user's branch into every write body; the row's
  // own branch decides scope (the query), so this is accepted and ignored.
  @IsOptional()
  @IsInt()
  branchId?: number;
}
