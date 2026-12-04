<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * A product of a Flexit Lite shop, entered by hand.
 */
class LiteProduct extends Model
{
    protected $fillable = ['owner', 'name', 'atg', 'unit', 'price', 'barcode', 'code'];

    protected $hidden = ['owner', 'created_at', 'updated_at'];

    protected function casts(): array
    {
        return ['price' => 'float'];
    }
}
