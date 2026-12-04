<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // "Flexit Lite": a shop without 1C sells from its own product list
        // and prints on the physical cash register (ՀԴՄ).
        Schema::table('users', function (Blueprint $table): void {
            $table->boolean('can_lite')->default(false)->after('can_supplier_order');
        });

        // Products of a shop. "owner" is the shop: "e<db_entry_id>" when the
        // user belongs to a company, else "u<user_id>".
        Schema::create('lite_products', function (Blueprint $table): void {
            $table->id();
            $table->string('owner', 32)->index();
            $table->string('name', 50);
            $table->string('atg', 20);
            $table->string('unit', 20)->default('հատ');
            $table->decimal('price', 15, 2);
            $table->string('barcode', 64)->nullable();
            $table->string('code', 50)->nullable();
            $table->timestamps();
            $table->index(['owner', 'barcode']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('lite_products');
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('can_lite');
        });
    }
};
