import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsNotEmpty, IsString, Matches,
  MaxLength, ValidateNested } from 'class-validator';

export class ThemeDraftFieldDto {
  @IsString() @IsNotEmpty() @MaxLength(300) key!: string;
  @IsString() @IsNotEmpty() @MaxLength(256) digest!: string;
}

export class CreateThemeTranslationDraftDto {
  @IsString() @Matches(/^[1-9][0-9]{0,19}$/) themeId!: string;
  @IsString() @MaxLength(300) @IsNotEmpty() resourceGid!: string;
  @IsString() @Matches(/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/) targetLocale!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50)
  @ValidateNested({ each: true }) @Type(() => ThemeDraftFieldDto)
  selectedFields!: ThemeDraftFieldDto[];
}
