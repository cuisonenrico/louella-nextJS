import {
  BadRequestException,
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseArrayPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { InventoryService } from './inventory.service';
import { InventoryWorkbookService } from './inventory-workbook.service';
import { InventoryCommentsService } from './inventory-comments.service';
import { CreateInventoryCommentDto } from './dto/create-inventory-comment.dto';
import { Idempotent } from '../common/decorators/idempotent.decorator';
import { InventoryWorkbookQueryDto } from './dto/inventory-workbook-query.dto';
import { CreateInventoryDto } from './dto/create-inventory.dto';
import { UpdateInventoryDto } from './dto/update-inventory.dto';
import { UpdateInventoryItemDto } from './dto/update-inventory-bulk.dto';
import { InventoryDateQueryDto } from './dto/inventory-date-query.dto';
import { InventoryDateRangeQueryDto } from './dto/inventory-date-range-query.dto';
import { InventorySummaryQueryDto } from './dto/inventory-summary-query.dto';
import {
  InventoryDashboardQueryDto,
  RejectionQueryDto,
} from './dto/inventory-dashboard-query.dto';
import { InventoryGapsQueryDto } from './dto/inventory-gaps-query.dto';
import { RecascadeDto } from './dto/recascade.dto';
import { CurrentUser } from '../common/decorators/user.decorator';
import type { RequestUser } from '../common/utils/branch-access';
import { Roles } from '../common/decorators/roles.decorator';
import { Autofill } from '../common/decorators/autofill.decorator';
import { BranchGuard } from '../common/guards/branch.guard';
import { RequireFeature } from '../common/decorators/require-feature.decorator';
import { clampPage, clampPageSize } from '../common/utils/pagination.util';

@Controller('inventory')
@RequireFeature('inventory-history')
@Roles(UserRole.VIEWER)
// RolesGuard is not listed here: it is registered globally as an APP_GUARD in
// app.module. Re-declaring it made the guard list read as though everything on
// it were controller-local, which is very likely how inventory-import ended up
// without the BranchGuard it needed — BranchGuard *is* controller-local, and it
// is the only thing this list has to say.
@UseGuards(BranchGuard)
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly workbookService: InventoryWorkbookService,
    private readonly comments: InventoryCommentsService,
  ) {}

  // ── Comment threads on a row ───────────────────────────────────────────────
  // Reading follows reading the row; writing needs its own key. A row in
  // another branch is 404 (scoped find in the service).
  @Get(':id/comments')
  listComments(@Param('id', ParseIntPipe) id: number, @Query('branchId') branchIdStr?: string) {
    return this.comments.list(id, parseBranchId(branchIdStr));
  }

  @Post(':id/comments')
  @Idempotent()
  @RequireFeature('inventory-history:comment')
  @Roles(UserRole.INVENTORY)
  addComment(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: CreateInventoryCommentDto,
    @CurrentUser() user: RequestUser,
    @Query('branchId') branchIdStr?: string,
  ) {
    return this.comments.create(id, body.body, user.id!, parseBranchId(branchIdStr));
  }

  @Post(':id/comments/resolve')
  @RequireFeature('inventory-history:resolve-comments')
  @Roles(UserRole.ADMIN)
  resolveComments(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: RequestUser,
    @Query('branchId') branchIdStr?: string,
  ) {
    return this.comments.resolve(id, user.id!, parseBranchId(branchIdStr));
  }

  @Post()
  @RequireFeature('inventory-history:create')
  @Roles(UserRole.INVENTORY)
  create(
    @Body() body: CreateInventoryDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.inventoryService.create(body, user?.id, user?.permissions ?? []);
  }

  @Post('bulk')
  @RequireFeature('inventory-history:create')
  @Roles(UserRole.INVENTORY)
  createBulk(
    @Body(new ParseArrayPipe({ items: CreateInventoryDto }))
    body: CreateInventoryDto[],
    @CurrentUser() user: RequestUser,
  ) {
    return this.inventoryService.createBulk(body, user?.id, user?.permissions ?? []);
  }

  // One request for a whole sheet save. The per-row PATCH path below is still
  // the right call for a single edit; sending 165 of them is not.
  @Patch('bulk')
  @RequireFeature('inventory-history:edit')
  @Roles(UserRole.INVENTORY)
  updateBulk(
    @Body(new ParseArrayPipe({ items: UpdateInventoryItemDto }))
    body: UpdateInventoryItemDto[],
    @CurrentUser() user: RequestUser,
    @Query('branchId') branchIdStr?: string,
  ) {
    return this.inventoryService.updateBulk(
      body,
      parseBranchId(branchIdStr),
      user?.id,
      user?.permissions ?? [],
    );
  }

  @Get()
  findAll(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query('branchId') branchIdStr?: string,
  ) {
    return this.inventoryService.findAll(
      clampPage(page),
      clampPageSize(limit),
      parseBranchId(branchIdStr),
    );
  }

  @Get('search')
  search(
    @Query('q') q: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query('branchId') branchIdStr?: string,
  ) {
    return this.inventoryService.search(
      q ?? '',
      clampPage(page),
      clampPageSize(limit),
      parseBranchId(branchIdStr),
    );
  }

  @Get('branch/:branchId')
  findByBranch(
    @Param('branchId', ParseIntPipe) branchId: number,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
  ) {
    return this.inventoryService.findByBranch(branchId, clampPage(page), clampPageSize(limit));
  }

  @Get('product/:productId')
  findByProduct(
    @Param('productId', ParseIntPipe) productId: number,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query('branchId') branchIdStr?: string,
  ) {
    return this.inventoryService.findByProduct(
      productId,
      clampPage(page),
      clampPageSize(limit),
      parseBranchId(branchIdStr),
    );
  }

  // The inventory sheet. Tops up today's placeholder rows before reading them,
  // which is what the 11 PM cron used to do.
  @Autofill('inventory')
  @Get('date')
    // The dashboard aggregates this, so a role holding `dashboard` but not the
    // owning screen's key must still be able to read it.
  @RequireFeature('inventory-history', 'dashboard')
  findByDateAllBranches(
    @Query() query: InventoryDateRangeQueryDto,
    @Query('branchId') branchIdStr?: string,
  ) {
    const branchId = branchIdStr ? parseInt(branchIdStr, 10) : undefined;
    return this.inventoryService.findByDateAllBranches(
      query.startDate,
      query.endDate,
      branchId,
    );
  }

  // Single-branch inventory sheet, and the mobile app's quick-entry screen.
  @Autofill('inventory')
  @Get('branch/:branchId/date')
  async findByDate(
    @Param('branchId', ParseIntPipe) branchId: number,
    @Query() query: InventoryDateQueryDto,
  ) {
    const rows = await this.inventoryService.findByDate(branchId, query.date);
    // Merged after the (possibly cached) read so comment counts are never stale.
    const counts = await this.comments.countsFor(rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, ...counts.get(r.id)! }));
  }

  @Get('branch/:branchId/date-range')
  findByBranchDateRange(
    @Param('branchId', ParseIntPipe) branchId: number,
    @Query() query: InventoryDateRangeQueryDto,
  ) {
    const startDate = query.startDate ?? query.endDate;
    if (!startDate) {
      throw new BadRequestException('startDate or endDate is required');
    }
    return this.inventoryService.findByBranchDateRange(
      branchId,
      startDate,
      query.endDate,
    );
  }

  @Get('dashboard')
  // The dashboard aggregates this, so the owning screen's key is not the only
  // way in — but the trend itself is a `sensitive` panel, so the panel key is
  // what grants it, not plain `dashboard`.
  @RequireFeature('inventory-history', 'dashboard:revenue-trend')
  getDashboard(@Query() query: InventoryDashboardQueryDto) {
    const branchId = query.branchId ? parseInt(query.branchId, 10) : null;
    return this.inventoryService.getDashboard(
      branchId,
      query.startDate,
      query.endDate,
    );
  }

  @Get('summary')
  getSummary(@Query() query: InventorySummaryQueryDto) {
    const branchId = query.branchId ? parseInt(query.branchId, 10) : null;
    return this.inventoryService.getSummary(
      branchId,
      query.startDate,
      query.endDate,
    );
  }

  @Get('export-sales')
  @RequireFeature('inventory-history:export-sales')
  async exportSales(
    @Query() query: InventoryDashboardQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const branchId = query.branchId ? parseInt(query.branchId, 10) : null;
    const csv = await this.inventoryService.exportSalesCsv(
      branchId,
      query.startDate,
      query.endDate,
    );
    const start = query.startDate ?? 'all';
    const end = query.endDate ?? 'all';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sales-report-${start}-to-${end}.csv"`,
    );
    return new StreamableFile(Buffer.from(csv, 'utf-8'));
  }

  /**
   * One branch's days as an XLSX in the paper sheet's layout: a sheet per day
   * plus a Summary. It carries sales and cash, so it needs the revenue panel —
   * managers do not get it unless an admin grants it.
   */
  @Get('export-workbook')
  @RequireFeature('inventory-history:revenue')
  async exportWorkbook(
    @Query() query: InventoryWorkbookQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { buffer, fileName } = await this.workbookService.export(
      query.branchId,
      query.from,
      query.to,
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return new StreamableFile(buffer);
  }

  @Get('gaps')
  @RequireFeature('inventory-history:gaps')
  getGaps(@Query() query: InventoryGapsQueryDto) {
    const branchId = query.branchId ? parseInt(query.branchId, 10) : null;
    return this.inventoryService.getGaps(
      branchId,
      query.startDate,
      query.endDate,
    );
  }

  @Post('recascade')
  @RequireFeature('inventory-history:recascade')
  @Roles(UserRole.INVENTORY)
  recascade(@Body() body: RecascadeDto) {
    return this.inventoryService.recascadeLeftovers(
      body.branchId,
      body.productId,
      body.fromDate,
    );
  }

  @Get('rejection-by-product')
  // As with the dashboard endpoint: `dashboard:rejections` is a sensitive
  // panel, so holding it — not plain `dashboard` — is what grants this.
  @RequireFeature('inventory-history', 'dashboard:rejections')
  getRejectionByProduct(@Query() query: RejectionQueryDto) {
    const branchId = query.branchId ? parseInt(query.branchId, 10) : null;
    return this.inventoryService.getRejectionByProduct(
      branchId,
      query.startDate,
      query.endDate,
      query.type,
    );
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Query('branchId') branchIdStr?: string,
  ) {
    return this.inventoryService.findOne(id, parseBranchId(branchIdStr));
  }

  /** Every recorded change to this row: what, from what, who and when. */
  @Get(':id/history')
  history(
    @Param('id', ParseIntPipe) id: number,
    @Query('branchId') branchIdStr?: string,
  ) {
    return this.inventoryService.history(id, parseBranchId(branchIdStr));
  }

  @Patch(':id')
  @RequireFeature('inventory-history:edit')
  @Roles(UserRole.INVENTORY)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateInventoryDto,
    @CurrentUser() user: RequestUser,
    @Query('branchId') branchIdStr?: string,
  ) {
    return this.inventoryService.update(
      id,
      body,
      parseBranchId(branchIdStr),
      user?.id,
      user?.permissions ?? [],
    );
  }

  @Delete(':id')
  @RequireFeature('inventory-history:delete')
  @Roles(UserRole.INVENTORY)
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
    @Query('branchId') branchIdStr?: string,
  ) {
    return this.inventoryService.remove(
      id,
      parseBranchId(branchIdStr),
      user?.id,
    );
  }
}

/**
 * Resolve the effective branch scope from the request. For MANAGER users the
 * BranchGuard has already injected their own branchId into the query, so this
 * value is authoritative; for other roles it is the (optional) requested filter.
 */
function parseBranchId(raw?: string): number | undefined {
  if (raw == null || raw === '') return undefined;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}
