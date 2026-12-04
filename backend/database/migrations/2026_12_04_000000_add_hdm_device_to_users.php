<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A physical cash register (ՀԴՄ) in the shop's network. The Flexit
        // Android app on a phone in the same network prints through it.
        Schema::table('users', function (Blueprint $table): void {
            $table->string('hdm_ip', 64)->nullable()->after('ehdm_cashier_id');
            $table->unsignedInteger('hdm_port')->nullable()->after('hdm_ip');
            $table->text('hdm_password')->nullable()->after('hdm_port');
            $table->text('hdm_cashier_pin')->nullable()->after('hdm_password');
            $table->unsignedSmallInteger('hdm_dep')->nullable()->after('hdm_cashier_pin');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn(['hdm_ip', 'hdm_port', 'hdm_password', 'hdm_cashier_pin', 'hdm_dep']);
        });
    }
};
