<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Symfony\Component\HttpFoundation\IpUtils;

class DbEntry extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'is_demo',
        'username',
        'password',
        'api_get_purchase',
        'api_get_orders',
        'api_post_orders',
        'api_post_purchases',
        'api_price_check',
        'api_sales',
        'api_sales_by_warehouse',
        'api_debts',
        'api_dashboard',
        'api_frozen_stock',
        'api_abc',
        'api_overdue_debts',
        'api_sales_monthly',
        'api_retail_plan',
        'api_retail_suppliers',
        'api_supplier_list',
        'api_supplier_order',
        'api_monthly_report',
        'api_cash_flow',
        'api_lost_sales',
        'inactivity_days',
        'inactivity_responsible_id',
        'allowed_ips',
        'catalog_url',
        'api_stock',
        'api_partners',
        'api_sales_order',
        'einvoice_tin',
        'einvoice_login',
        'einvoice_password',
        'ehdm_mode',
        'ehdm_crn',
        'ehdm_dep',
        'ehdm_cert',
        'ehdm_cert_password',
    ];

    // The e-invoicing password never leaves the server.
    protected $hidden = [
        'einvoice_password',
        'ehdm_cert',
        'ehdm_cert_password',
    ];

    protected function casts(): array
    {
        return [
            'is_demo' => 'boolean',
            'einvoice_password' => 'encrypted',
            'ehdm_cert' => 'encrypted',
            'ehdm_cert_password' => 'encrypted',
            'ehdm_dep' => 'integer',
            'ehdm_seq' => 'integer',
        ];
    }

    public function hasEinvoiceAccount(): bool
    {
        return filled($this->einvoice_tin) && filled($this->einvoice_login) && filled($this->einvoice_password);
    }

    /**
     * The electronic cash register can print: "mock" needs only the mode;
     * "test" and "live" need the register number and the certificate.
     */
    public function hasEhdm(): bool
    {
        return match ($this->ehdm_mode) {
            'mock' => true,
            'test', 'live' => filled($this->ehdm_crn) && filled($this->ehdm_cert),
            default => false,
        };
    }

    /**
     * Whether a request's IP is in the company's network (allowed_ips: IPs or
     * ranges like 203.0.113.0/24). An empty list allows nobody.
     */
    public function allowsIp(?string $ip): bool
    {
        $allowed = preg_split('/[\s,;]+/', (string) $this->allowed_ips, -1, PREG_SPLIT_NO_EMPTY);

        return $ip !== null && IpUtils::checkIp($ip, $allowed);
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    // Gets the summary of who has not used the terminal.
    public function inactivityResponsible(): BelongsTo
    {
        return $this->belongsTo(User::class, 'inactivity_responsible_id');
    }
}
