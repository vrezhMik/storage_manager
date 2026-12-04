<?php

namespace App\Filament\Resources;

use App\Filament\Resources\UserResource\Pages;
use App\Models\User;
use Filament\Actions;
use Filament\Forms;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Tables;
use Filament\Tables\Table;
use Illuminate\Support\Facades\Hash;
use BackedEnum;
use UnitEnum;

class UserResource extends Resource
{
    protected static ?string $model = User::class;

    protected static string|BackedEnum|null $navigationIcon = 'heroicon-o-users';

    protected static string|UnitEnum|null $navigationGroup = 'Admin';

    public static function form(Schema $schema): Schema
    {
        return $schema->schema([
            Forms\Components\TextInput::make('name')
                ->label('Name')
                ->required()
                ->maxLength(255),
            Forms\Components\TextInput::make('email')
                ->label('Email')
                ->email()
                ->required()
                ->unique(ignoreRecord: true),
            Forms\Components\TextInput::make('password')
                ->label('Password')
                ->password()
                ->revealable()
                ->required(fn (string $context) => $context === 'create')
                ->dehydrateStateUsing(fn ($state) => filled($state) ? Hash::make($state) : null)
                ->dehydrated(fn ($state) => filled($state))
                ->maxLength(255),
            Forms\Components\Toggle::make('allow_manual_items')
                ->label('Allow manual item input')
                ->default(true)
                ->helperText('If disabled, users can only use camera/device scanning'),
            Forms\Components\Toggle::make('allow_manual_text_input')
                ->label('Allow manual text input')
                ->default(true)
                ->helperText('Controls whether the barcode input field is shown'),
            Section::make('Terminal sections')
                ->description('Sections this user can see in the terminal')
                ->columns(2)
                ->schema([
                    Forms\Components\Checkbox::make('can_documents_in')
                        ->label('Մուտքեր (Incoming)')
                        ->default(true),
                    Forms\Components\Checkbox::make('can_documents_out')
                        ->label('Ելքեր (Outgoing)')
                        ->default(true),
                    Forms\Components\Checkbox::make('can_reports')
                        ->label('Հաշվետվություններ (Reports)')
                        ->default(true),
                    Forms\Components\Checkbox::make('can_price_check')
                        ->label('Գնի հարցում (Price check)')
                        ->default(true),
                    Forms\Components\Checkbox::make('can_dashboard')
                        ->label('Flexit Դաշբորդ (Dashboard)')
                        ->default(false),
                    Forms\Components\Checkbox::make('can_assistant')
                        ->label('Flexik օգնական (Assistant)')
                        ->default(false),
                    Forms\Components\Checkbox::make('can_retail')
                        ->label('Մանրածախ (Retail)')
                        ->default(false),
                    Forms\Components\Checkbox::make('can_sales')
                        ->label('Վաճառքներ (Sales, e-invoicing)')
                        ->default(false),
                    Forms\Components\Checkbox::make('can_supplier_order')
                        ->label('Պատվեր մատակարարին (Supplier order)')
                        ->helperText('Պահեստը՝ Retail store դաշտից. դատարկ = բոլոր պահեստները։')
                        ->default(false),
                    Forms\Components\Checkbox::make('can_lite')
                        ->label('Flexit Lite (վաճառք ՀԴՄ-ով, առանց 1C)')
                        ->helperText('Սեփական ապրանքացանկ և կտրոններ ՀԴՄ սարքով։ Լրացրեք ներքևի ՀԴՄ IP, պորտ, գաղտնաբառ և PIN դաշտերը։')
                        ->default(false),
                    Forms\Components\Checkbox::make('network_restricted')
                        ->label('Միայն կազմակերպության ցանցից')
                        ->helperText('Մանրածախ և Գնի հարցում բաժինները կբացվեն միայն DB Config-ի Allowed IPs հասցեներից։')
                        ->default(false),
                    Forms\Components\TextInput::make('cosign_username')
                        ->label('CoSign login (e-signature)')
                        ->helperText('E-invoicing signing: fill in ONE of CoSign, Mobile ID or Nikita (this person\'s own). CoSign is used first if several are filled.')
                        ->maxLength(255),
                    Forms\Components\TextInput::make('cosign_password')
                        ->label('CoSign password')
                        ->password()
                        ->helperText('Stored encrypted. Leave empty to keep the current password.')
                        ->dehydrated(fn ($state) => filled($state))
                        ->maxLength(255),
                    Forms\Components\TextInput::make('mobile_id_phone')
                        ->label('Mobile ID phone')
                        ->helperText('Phone with Mobile ID on the SIM, e.g. 37491123456. The user confirms on the phone.')
                        ->tel()
                        ->maxLength(20),
                    Forms\Components\TextInput::make('nikita_phone')
                        ->label('Nikita phone')
                        ->helperText('Phone with the Nikita app, e.g. 37491123456. The user confirms in the app.')
                        ->tel()
                        ->maxLength(20),
                    Forms\Components\TextInput::make('inactivity_days')
                        ->label('Telegram հիշեցում, եթե X աշխ. օր չի օգտվել')
                        ->helperText(fn (?User $record) => 'Դատարկ = ընկերության (DB Config) կարգավորումը, 0 = չհիշեցնել։ '
                            .($record?->telegram_chat_id ? 'Telegram-ը միացված է ✅' : 'Telegram-ը միացված չէ. օգտատերը այն միացնում է տերմինալի գլխավոր էջից։'))
                        ->numeric()
                        ->minValue(0)
                        ->maxValue(60),
                    Forms\Components\TextInput::make('ehdm_cashier_id')
                        ->label('e-ՀԴՄ cashier number (Գանձապահ)')
                        ->helperText('Printed on this user\'s receipts. Empty = 1. For a physical ՀԴՄ it is the operator (cashier) number on the register.')
                        ->numeric()
                        ->minValue(1),
                    Forms\Components\TextInput::make('hdm_ip')
                        ->label('ՀԴՄ IP (physical register)')
                        ->helperText('The cash register in the shop\'s network, e.g. 192.168.1.50. The user prints from the Flexit Android app on a phone in the same network. Empty = e-ՀԴՄ only.')
                        ->maxLength(64),
                    Forms\Components\TextInput::make('hdm_port')
                        ->label('ՀԴՄ port')
                        ->helperText('As set on the register\'s keyboard.')
                        ->numeric()
                        ->minValue(1)
                        ->maxValue(65535),
                    Forms\Components\TextInput::make('hdm_password')
                        ->label('ՀԴՄ password (network access)')
                        ->password()
                        ->helperText('Stored encrypted. Leave empty to keep the current password.')
                        ->dehydrated(fn ($state) => filled($state))
                        ->maxLength(255),
                    Forms\Components\TextInput::make('hdm_cashier_pin')
                        ->label('ՀԴՄ cashier PIN')
                        ->password()
                        ->helperText('The operator\'s PIN on the register. Stored encrypted. Leave empty to keep it.')
                        ->dehydrated(fn ($state) => filled($state))
                        ->maxLength(32),
                    Forms\Components\TextInput::make('hdm_dep')
                        ->label('ՀԴՄ department (Բաժին)')
                        ->helperText('Department number on the register for this user\'s goods. Empty = 1.')
                        ->numeric()
                        ->minValue(1),
                    Forms\Components\TextInput::make('retail_store')
                        ->label('Retail store (Խանութ)')
                        ->helperText('Store (warehouse) name exactly as in 1C. The user sees only this store. Empty = all stores.')
                        ->maxLength(255),
                    Forms\Components\TextInput::make('partners_manager')
                        ->label('1C manager (Վաճառքների գործընկերներ)')
                        ->helperText('The user\'s name exactly as in 1C ("Основной менеджер" of partners). The buyer list shows only their partners. Empty = all partners.')
                        ->maxLength(255),
                ]),
            Forms\Components\Select::make('db_entry_id')
                ->label('DB Config')
                ->relationship('dbEntry', 'name')
                ->searchable()
                ->preload()
                ->native(false)
                ->helperText('Assign which remote DB/API config this user will use')
                ->nullable(),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
                ->columns([
                    Tables\Columns\TextColumn::make('name')
                        ->sortable()
                        ->searchable(),
                    Tables\Columns\TextColumn::make('email')
                        ->sortable()
                        ->searchable(),
                    Tables\Columns\TextColumn::make('dbEntry.name')
                        ->label('DB Config')
                        ->sortable()
                        ->default('-'),
                    Tables\Columns\IconColumn::make('allow_manual_items')
                        ->boolean()
                        ->label('Manual input'),
                    Tables\Columns\IconColumn::make('allow_manual_text_input')
                        ->boolean()
                        ->label('Text input'),
                    Tables\Columns\TextColumn::make('last_seen_at')
                        ->label('Վերջին ակտիվություն')
                        ->dateTime('d.m.Y H:i', 'Asia/Yerevan')
                        ->sortable()
                        ->placeholder('—'),
                    Tables\Columns\IconColumn::make('telegram_connected')
                        ->label('Telegram')
                        ->state(fn (User $record) => filled($record->telegram_chat_id))
                        ->boolean(),
                    Tables\Columns\TextColumn::make('visible_sections')
                        ->label('Sections')
                        ->state(fn (User $record) => collect([
                            'can_documents_in' => 'Մուտքեր',
                            'can_documents_out' => 'Ելքեր',
                            'can_reports' => 'Հաշվետվություններ',
                            'can_price_check' => 'Գնի հարցում',
                            'can_dashboard' => 'Flexit Դաշբորդ',
                            'can_assistant' => 'Flexik օգնական',
                            'can_retail' => 'Մանրածախ',
                            'can_sales' => 'Վաճառքներ',
                            'can_supplier_order' => 'Պատվեր մատակարարին',
                            'can_lite' => 'Flexit Lite',
                        ])->filter(fn ($label, $column) => (bool) $record->{$column})->values()->all())
                        ->badge()
                        ->placeholder('—'),
                    Tables\Columns\TextColumn::make('created_at')
                        ->dateTime()
                        ->sortable(),
                ])
            ->actions([
                Actions\EditAction::make(),
            ])
            ->bulkActions([
                Actions\DeleteBulkAction::make(),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ManageUsers::route('/'),
        ];
    }
}
